"""Sarvam TTS/STT blueprint for the Wari Walk server (Flask).

Add to app.py:
    from tts import tts_bp
    app.register_blueprint(tts_bp)

Environment:
    SARVAM_API_KEY          (required; never put it in the app)
    SARVAM_TTS_MODEL        default bulbul:v3
    SARVAM_TTS_SPEAKER      default neha
    SARVAM_API_URL          default https://api.sarvam.ai
    SARVAM_RETRY_BASE_MS    default 800
    WARl_TTS_CACHE_DIR      optional cache directory (default server/tts_cache)

Endpoints:
    POST /api/tts            {text, lang} -> {ok, chunks:[{hash, url, chars}]}
    GET  /api/tts/audio/<h>  cached wav
    POST /api/stt            multipart file + lang -> {ok, transcript}
"""
import base64
import hashlib
import json
import os
import queue
import re
import threading
import time
import urllib.error
import urllib.request

from flask import Blueprint, jsonify, request, send_file

tts_bp = Blueprint("tts", __name__)

ROOT = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.environ.get("WARI_TTS_CACHE_DIR") or os.path.join(ROOT, "tts_cache")
CHUNK_LIMIT = 1800  # Sarvam limit is 2500 characters per request
LANG_CODES = {"en": "en-IN", "hi": "hi-IN", "mr": "mr-IN", "bn": "bn-IN", "gu": "gu-IN", "kn": "kn-IN", "ml": "ml-IN", "od": "od-IN", "pa": "pa-IN", "ta": "ta-IN", "te": "te-IN"}


def api_key():
    key = os.environ.get("SARVAM_API_KEY", "")
    return "" if not key or key == "your_key_here" else key


def split_text(text, limit=CHUNK_LIMIT):
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    if not text:
        return []
    if len(text) <= limit:
        return [text]
    parts = re.split(r"(?<=[।.!?])\s+", text)
    chunks, cur = [], ""
    for part in parts:
        part = part.strip()
        if not part:
            continue
        if len(part) > limit:
            if cur:
                chunks.append(cur)
                cur = ""
            wcur = ""
            for word in part.split(" "):
                if len(word) > limit:
                    if wcur:
                        chunks.append(wcur)
                        wcur = ""
                    for i in range(0, len(word), limit):
                        chunks.append(word[i:i + limit])
                elif len(wcur) + len(word) + 1 <= limit:
                    wcur = (wcur + " " + word).strip()
                else:
                    if wcur:
                        chunks.append(wcur)
                    wcur = word
            cur = wcur
        elif len(cur) + len(part) + 1 <= limit:
            cur = (cur + " " + part).strip()
        else:
            if cur:
                chunks.append(cur)
            cur = part
    if cur:
        chunks.append(cur)
    return [c for c in chunks if c.strip()]


def cache_key(chunk, lang):
    raw = f"{os.environ.get('SARVAM_TTS_MODEL', 'bulbul:v3')}|{os.environ.get('SARVAM_TTS_SPEAKER', 'neha')}|{lang}|{chunk}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def cache_path(key):
    return os.path.join(CACHE_DIR, key + ".wav")


def request_with_retry(url, data, headers, timeout=60):
    retries = int(os.environ.get("SARVAM_MAX_RETRIES", "4"))
    base_ms = float(os.environ.get("SARVAM_RETRY_BASE_MS", "800"))
    last = (0, b"", {})
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, data=data, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.status, resp.read(), dict(resp.headers)
        except urllib.error.HTTPError as e:
            body = e.read()
            last = (e.code, body, dict(e.headers))
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                delay = base_ms / 1000.0 * (2 ** attempt)
                ra = e.headers.get("Retry-After") if e.headers else None
                if ra:
                    try:
                        delay = max(delay, min(float(ra), 10.0))
                    except ValueError:
                        pass
                time.sleep(delay)
                continue
            return last
        except Exception as e:  # network error
            last = (0, str(e).encode("utf-8"), {})
            if attempt < retries:
                time.sleep(base_ms / 1000.0 * (2 ** attempt))
                continue
            return last
    return last


def sarvam_tts_chunk(chunk, lang):
    key = cache_key(chunk, lang)
    path = cache_path(key)
    if os.path.exists(path):
        with open(path, "rb") as f:
            return key, f.read()
    key_api = api_key()
    if not key_api:
        raise RuntimeError("no_key")
    url = os.environ.get("SARVAM_API_URL", "https://api.sarvam.ai").rstrip("/") + "/text-to-speech"
    payload = {
        "text": chunk, "language_code": LANG_CODES.get(lang, "en-IN"),
        "model": os.environ.get("SARVAM_TTS_MODEL", "bulbul:v3"),
        "speaker": os.environ.get("SARVAM_TTS_SPEAKER", "neha"), "output_audio_codec": "wav",
    }
    status, body, _ = request_with_retry(url, json.dumps(payload).encode("utf-8"), {"Content-Type": "application/json", "api-subscription-key": key_api})
    if status != 200:
        raise RuntimeError(f"tts_http_{status}")
    audios = json.loads(body.decode("utf-8")).get("audios") or []
    if not audios:
        raise RuntimeError("tts_no_audio")
    wav = base64.b64decode(audios[0])
    os.makedirs(CACHE_DIR, exist_ok=True)
    tmp = path + f".tmp{threading.get_ident()}"
    with open(tmp, "wb") as f:
        f.write(wav)
    os.replace(tmp, path)
    return key, wav


class TTSQueue:
    """Single worker queue so Sarvam requests go out one at a time, in order."""

    def __init__(self):
        self.q = queue.Queue()
        threading.Thread(target=self._run, daemon=True).start()

    def _run(self):
        while True:
            job = self.q.get()
            try:
                job["result"] = sarvam_tts_chunk(job["chunk"], job["lang"])
                job["error"] = None
            except Exception as e:  # noqa: BLE001
                job["result"] = None
                job["error"] = e
            finally:
                job["event"].set()
                self.q.task_done()

    def submit(self, chunk, lang):
        job = {"chunk": chunk, "lang": lang, "event": threading.Event(), "result": None, "error": None}
        self.q.put(job)
        return job


QUEUE = TTSQueue()


@tts_bp.route("/api/tts", methods=["POST"])
def tts():
    payload = request.get_json(silent=True) or {}
    text = str(payload.get("text") or "")
    lang = payload.get("lang") if payload.get("lang") in LANG_CODES else "en"
    chunks = split_text(text)
    if not chunks:
        return jsonify({"ok": False, "error": "empty_text"}), 400
    if not api_key():
        return jsonify({"ok": False, "fallback": True, "reason": "no_key"}), 200
    jobs = []
    for chunk in chunks:
        key = cache_key(chunk, lang)
        if os.path.exists(cache_path(key)):
            jobs.append({"key": key, "chars": len(chunk), "cached": True})
        else:
            jobs.append({"key": key, "chars": len(chunk), "cached": False, "job": QUEUE.submit(chunk, lang)})
    out = []
    for j in jobs:
        if "job" in j:
            j["job"]["event"].wait(timeout=120)
            if j["job"]["error"] is not None:
                return jsonify({"ok": False, "fallback": True, "reason": str(j["job"]["error"])}), 200
        out.append({"hash": j["key"], "url": f"/api/tts/audio/{j['key']}.wav", "chars": j["chars"], "cached": j["cached"]})
    return jsonify({"ok": True, "lang": lang, "chunks": out})


@tts_bp.route("/api/tts/audio/<key>", methods=["GET"])
def tts_audio(key):
    key = key.replace(".wav", "")
    if not re.fullmatch(r"[0-9a-f]{64}", key) or not os.path.exists(cache_path(key)):
        return jsonify({"ok": False, "error": "not_found"}), 404
    return send_file(cache_path(key), mimetype="audio/wav", max_age=86400)


@tts_bp.route("/api/stt", methods=["POST"])
def stt():
    if not api_key():
        return jsonify({"ok": False, "fallback": True, "reason": "no_key"}), 200
    f = request.files.get("file")
    if not f:
        return jsonify({"ok": False, "error": "no_file"}), 400
    lang = request.form.get("lang") if request.form.get("lang") in LANG_CODES else "en"
    boundary = "----wari" + hashlib.md5(str(time.time()).encode()).hexdigest()
    fields = {"model": "saaras:v4", "mode": "transcribe", "language_code": LANG_CODES[lang]}
    body = b"".join(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode("utf-8") for k, v in fields.items())
    body += f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{f.filename or 'speech.m4a'}\"\r\nContent-Type: {f.mimetype or 'audio/mp4'}\r\n\r\n".encode("utf-8") + f.read() + b"\r\n"
    body += f"--{boundary}--\r\n".encode("utf-8")
    url = os.environ.get("SARVAM_API_URL", "https://api.sarvam.ai").rstrip("/") + "/speech-to-text"
    status, resp, _ = request_with_retry(url, body, {"Content-Type": f"multipart/form-data; boundary={boundary}", "api-subscription-key": api_key()})
    if status != 200:
        return jsonify({"ok": False, "fallback": True, "reason": f"stt_http_{status}"}), 200
    return jsonify({"ok": True, "transcript": json.loads(resp.decode("utf-8")).get("transcript", ""), "lang": lang})
