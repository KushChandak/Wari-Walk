"""Drop-in Flask blueprint for on-demand story dubbing with Sarvam AI.

Add it to the existing Wari Walk server (the one that already serves the Dindi
endpoints):

    from dubbing import dubbing_bp
    app.register_blueprint(dubbing_bp)

The blueprint provides:

    POST /api/stories/dub              {storyId, lang}
    GET  /api/stories/dub?storyId=...&lang=...
    GET  /api/stories/audio/<storyId>/<lang>

It reads the Marathi source audio from ``audio/mr/<storyId>.mp3`` (listed in
``stories_manifest.json``), asks Sarvam Dubbing to translate it, converts the
returned WAV to a 48 kbps mono MP3 with ``lameenc``, stores the result under
``dubbed/<storyId>/<lang>.mp3`` and caches the SRT text next to it.

Environment variables:

    SARVAM_API_KEY       required for dubbing
    DUB_BUDGET_MINUTES   optional, default 20 (about Rs 800 at Rs 40/min)
"""

from __future__ import annotations

import array
import io
import json
import os
import pathlib
import re
import sqlite3
import threading
import time
import urllib.error
import urllib.request
import wave
from urllib.parse import quote

from flask import Blueprint, jsonify, request, send_file

BASE_DIR = pathlib.Path(__file__).resolve().parent
STORIES_MANIFEST = BASE_DIR / "stories_manifest.json"
DUBBED_DIR = BASE_DIR / "dubbed"
DB_PATH = BASE_DIR / "dubbing.db"

SARVAM_BASE = "https://api.sarvam.ai"
SOURCE_LANG = "mr-IN"
LANG_CODES = {
    "hi": "hi-IN",
    "bn": "bn-IN",
    "gu": "gu-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "od": "or-IN",  # Odia is or-IN for Dubbing
    "pa": "pa-IN",
    "ta": "ta-IN",
    "te": "te-IN",
    "en": "en-IN",
}

JOB_LOCK = threading.Lock()

dubbing_bp = Blueprint("dubbing", __name__)


def _api_key() -> str:
    return os.environ.get("SARVAM_API_KEY", "").strip()


def _budget_minutes() -> float:
    try:
        return float(os.environ.get("DUB_BUDGET_MINUTES", "20"))
    except ValueError:
        return 20.0


def _db() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = _db()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS jobs (
                story_id TEXT NOT NULL,
                lang TEXT NOT NULL,
                job_id TEXT,
                status TEXT NOT NULL DEFAULT 'processing',
                progress INTEGER NOT NULL DEFAULT 0,
                error TEXT,
                created_at REAL,
                updated_at REAL,
                budget_added INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (story_id, lang)
            );
            CREATE TABLE IF NOT EXISTS budget (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                minutes_used REAL NOT NULL DEFAULT 0
            );
            INSERT OR IGNORE INTO budget (id, minutes_used) VALUES (1, 0);
            """
        )
        conn.commit()
    finally:
        conn.close()


def load_manifest() -> dict:
    if not STORIES_MANIFEST.exists():
        return {}
    try:
        data = json.loads(STORIES_MANIFEST.read_text("utf-8"))
    except (OSError, ValueError):
        return {}
    return data.get("stories", data)


def _audio_path(story_id: str) -> pathlib.Path | None:
    entry = load_manifest().get(story_id)
    if not entry:
        return None
    rel = entry.get("audio") if isinstance(entry, dict) else entry
    if not rel:
        return None
    return BASE_DIR / rel


def _estimate_minutes(audio_path: pathlib.Path) -> float:
    # The bundled Marathi MP3s are roughly 128 kbps (16 KB/s).
    try:
        size = audio_path.stat().st_size
    except OSError:
        return 0.0
    return (size / 16000.0) / 60.0


def _audio_url(story_id: str, lang: str) -> str:
    base = request.host_url.rstrip("/")
    return f"{base}/api/stories/audio/{quote(story_id, safe='/')}/{lang}"


def _cached_result(story_id: str, lang: str) -> dict | None:
    mp3 = DUBBED_DIR / story_id / f"{lang}.mp3"
    txt = DUBBED_DIR / story_id / f"{lang}.txt"
    if mp3.exists() and txt.exists():
        return {
            "ok": True,
            "status": "done",
            "progress": 100,
            "url": _audio_url(story_id, lang),
            "text": txt.read_text("utf-8"),
        }
    return None


def _sarvam_request(method: str, path: str, api_key: str, json_body=None, timeout: int = 60) -> dict:
    url = SARVAM_BASE + path
    headers = {"api-subscription-key": api_key}
    data = None
    if json_body is not None:
        data = json.dumps(json_body, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _upload_media(upload_url: str, audio_bytes: bytes, content_type: str = "audio/mpeg") -> int:
    req = urllib.request.Request(
        upload_url,
        data=audio_bytes,
        method="PUT",
        headers={
            "Content-Type": content_type,
            "x-ms-blob-type": "BlockBlob",
        },
    )
    with urllib.request.urlopen(req, timeout=180) as resp:
        return resp.status


def _download_bytes(url: str, timeout: int = 180) -> bytes:
    req = urllib.request.Request(url, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _srt_to_text(srt_bytes: bytes) -> str:
    text = srt_bytes.decode("utf-8", "replace")
    lines = []
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        if line.isdigit():
            continue
        if "-->" in line:
            continue
        line = re.sub(r"<[^>]+>", "", line).strip()
        if line:
            lines.append(line)
    return "\n".join(lines).strip()


def _convert_wav_to_mp3(wav_bytes: bytes) -> bytes:
    """Convert a WAV export to a 48 kbps mono MP3 using lameenc."""
    try:
        import lameenc
    except ImportError as exc:  # pragma: no cover - depends on deployment
        raise RuntimeError("lameenc is not installed; run pip install -r requirements.txt") from exc

    with wave.open(io.BytesIO(wav_bytes), "rb") as wav:
        channels = wav.getnchannels()
        sample_rate = wav.getframerate()
        sample_width = wav.getsampwidth()
        frames = wav.readframes(wav.getnframes())

    # Downmix stereo 16-bit PCM to mono so the MP3 is small and consistent.
    if channels == 2 and sample_width == 2:
        samples = array.array("h")
        samples.frombytes(frames)
        mono = array.array("h", ((samples[i] + samples[i + 1]) // 2 for i in range(0, len(samples) - 1, 2)))
        frames = mono.tobytes()
        channels = 1

    encoder = lameenc.Encoder()
    encoder.set_bit_rate(48)
    encoder.set_in_sample_rate(sample_rate)
    encoder.set_channels(channels)
    encoder.set_quality(2)
    mp3 = encoder.encode(frames)
    mp3 += encoder.flush()
    return bytes(mp3)


def _create_job(story_id: str, lang: str, audio_path: pathlib.Path, api_key: str) -> str:
    body = {
        "src_lang": SOURCE_LANG,
        "target_langs": [LANG_CODES[lang]],
        "export_options": ["audio", "srt"],
        "voice_cloning": True,
        "num_speakers": 1,
        "register": "classic-colloquial",
        "job_name": f"{story_id}->{lang}",
    }
    created = _sarvam_request("POST", "/dubbing/jobs", api_key, json_body=body)
    data = created.get("data") or {}
    job_id = data.get("job_id")
    upload_url = data.get("upload_url")
    if not job_id or not upload_url:
        raise RuntimeError("Sarvam did not return job_id/upload_url")
    _upload_media(upload_url, audio_path.read_bytes(), "audio/mpeg")
    _sarvam_request("POST", f"/dubbing/jobs/{job_id}/start", api_key)
    return job_id


def _live_duration(data: dict, target_lang: str) -> float:
    for key in ("export", "exports"):
        value = data.get(key)
        if isinstance(value, dict):
            value = [value]
        if isinstance(value, list):
            for item in value:
                if isinstance(item, dict) and item.get("target_language") == target_lang:
                    try:
                        return float(item.get("duration") or 0)
                    except (TypeError, ValueError):
                        pass
    return 0.0


def _poll_job(story_id: str, lang: str, job_id: str, api_key: str) -> dict:
    target = LANG_CODES[lang]
    live = _sarvam_request("GET", f"/dubbing/jobs/{job_id}/live-status", api_key)
    data = live.get("data") or {}
    status = data.get("status")
    try:
        progress = int(data.get("progress") or 0)
    except (TypeError, ValueError):
        progress = 0

    if status in ("failed", "deleted"):
        return {"status": "failed", "error": data.get("error_message") or "dubbing_failed", "progress": progress}

    if status in ("completed", "partial_failure"):
        exports_resp = _sarvam_request("GET", f"/dubbing/jobs/{job_id}/export-status?limit=100", api_key)
        exports = (exports_resp.get("data") or {}).get("exports") or []
        audio_export = next(
            (
                e
                for e in exports
                if e.get("target_language") == target
                and e.get("export_type") == "audio"
                and e.get("status") == "completed"
                and not e.get("is_stale")
            ),
            None,
        )
        srt_export = next(
            (
                e
                for e in exports
                if e.get("target_language") == target
                and e.get("export_type") == "srt"
                and e.get("status") == "completed"
                and not e.get("is_stale")
            ),
            None,
        )
        if audio_export and srt_export and audio_export.get("download_url") and srt_export.get("download_url"):
            wav_bytes = _download_bytes(audio_export["download_url"])
            srt_bytes = _download_bytes(srt_export["download_url"])
            mp3_bytes = _convert_wav_to_mp3(wav_bytes)
            text = _srt_to_text(srt_bytes)
            out_dir = DUBBED_DIR / story_id
            out_dir.mkdir(parents=True, exist_ok=True)
            (out_dir / f"{lang}.mp3").write_bytes(mp3_bytes)
            (out_dir / f"{lang}.txt").write_text(text, "utf-8")
            (out_dir / f"{lang}.srt").write_bytes(srt_bytes)
            duration = _live_duration(data, target)
            return {"status": "done", "progress": 100, "duration": duration, "text": text}

        failed = next(
            (e for e in exports if e.get("target_language") == target and e.get("status") == "failed"),
            None,
        )
        if failed:
            return {"status": "failed", "error": "export_failed", "progress": progress}
        return {"status": "processing", "progress": max(progress, 90)}

    return {"status": "processing", "progress": progress}


@dubbing_bp.route("/api/stories/dub", methods=["POST"])
def start_dub():
    body = request.get_json(silent=True) or {}
    story_id = body.get("storyId")
    lang = body.get("lang")
    if not story_id or not lang:
        return jsonify({"ok": False, "error": "invalid_request"}), 400
    if lang not in LANG_CODES:
        return jsonify({"ok": False, "error": "unsupported_language"}), 400

    api_key = _api_key()
    if not api_key:
        return jsonify({"ok": False, "error": "dubbing_not_configured"}), 200
    if not STORIES_MANIFEST.exists():
        return jsonify({"ok": False, "error": "dubbing_not_configured"}), 200

    audio_path = _audio_path(story_id)
    if audio_path is None:
        return jsonify({"ok": False, "error": "story_not_found"}), 404
    if not audio_path.exists():
        return jsonify({"ok": False, "error": "story_audio_missing"}), 404

    cached = _cached_result(story_id, lang)
    if cached:
        return jsonify(cached)

    init_db()
    with JOB_LOCK:
        conn = _db()
        try:
            row = conn.execute(
                "SELECT job_id, status FROM jobs WHERE story_id=? AND lang=?",
                (story_id, lang),
            ).fetchone()
            if row and row["job_id"] and row["status"] == "processing":
                return jsonify({"ok": True, "status": "processing", "progress": 0})
            if row and row["job_id"] and row["status"] == "done":
                # Cache files are missing; let GET re-fetch the completed exports.
                return jsonify({"ok": True, "status": "processing", "progress": 0})

            used = conn.execute("SELECT minutes_used FROM budget WHERE id=1").fetchone()["minutes_used"]
            estimate = _estimate_minutes(audio_path)
            if used + estimate > _budget_minutes():
                return jsonify({"ok": False, "error": "budget_exceeded"}), 200

            job_id = _create_job(story_id, lang, audio_path, api_key)
            now = time.time()
            conn.execute(
                """
                INSERT INTO jobs (story_id, lang, job_id, status, progress, error, created_at, updated_at, budget_added)
                VALUES (?, ?, ?, 'processing', 0, NULL, ?, ?, 0)
                ON CONFLICT(story_id, lang) DO UPDATE SET
                    job_id=excluded.job_id,
                    status='processing',
                    progress=0,
                    error=NULL,
                    updated_at=excluded.updated_at,
                    budget_added=0
                """,
                (story_id, lang, job_id, now, now),
            )
            conn.commit()
            return jsonify({"ok": True, "status": "processing", "progress": 0})
        except Exception as exc:  # keep the app's error contract
            conn.rollback()
            return jsonify({"ok": False, "error": "dubbing_failed", "message": str(exc)}), 200
        finally:
            conn.close()


@dubbing_bp.route("/api/stories/dub", methods=["GET"])
def get_dub():
    story_id = request.args.get("storyId")
    lang = request.args.get("lang")
    if not story_id or not lang:
        return jsonify({"ok": False, "error": "invalid_request"}), 400
    if lang not in LANG_CODES:
        return jsonify({"ok": False, "error": "unsupported_language"}), 400

    cached = _cached_result(story_id, lang)
    if cached:
        return jsonify(cached)

    api_key = _api_key()
    if not api_key:
        return jsonify({"ok": False, "error": "dubbing_not_configured"}), 200

    init_db()
    with JOB_LOCK:
        conn = _db()
        try:
            row = conn.execute(
                "SELECT job_id, status, progress, error, budget_added FROM jobs WHERE story_id=? AND lang=?",
                (story_id, lang),
            ).fetchone()
            if not row or not row["job_id"]:
                return jsonify({"ok": True, "status": "processing", "progress": 0})
            if row["status"] == "failed":
                return jsonify({"ok": True, "status": "failed", "error": row["error"] or "dubbing_failed"})

            result = _poll_job(story_id, lang, row["job_id"], api_key)
            now = time.time()
            if result["status"] == "done":
                if not row["budget_added"]:
                    minutes = float(result.get("duration") or 0) / 60.0
                    if minutes <= 0:
                        audio_path = _audio_path(story_id)
                        minutes = _estimate_minutes(audio_path) if audio_path else 0.0
                    conn.execute("UPDATE budget SET minutes_used = minutes_used + ? WHERE id=1", (minutes,))
                    conn.execute(
                        "UPDATE jobs SET status='done', progress=100, error=NULL, updated_at=?, budget_added=1 WHERE story_id=? AND lang=?",
                        (now, story_id, lang),
                    )
                else:
                    conn.execute(
                        "UPDATE jobs SET status='done', progress=100, error=NULL, updated_at=? WHERE story_id=? AND lang=?",
                        (now, story_id, lang),
                    )
                conn.commit()
                cached = _cached_result(story_id, lang)
                if cached:
                    return jsonify(cached)
                return jsonify(
                    {
                        "ok": True,
                        "status": "done",
                        "progress": 100,
                        "url": _audio_url(story_id, lang),
                        "text": result.get("text", ""),
                    }
                )
            if result["status"] == "failed":
                conn.execute(
                    "UPDATE jobs SET status='failed', error=?, updated_at=? WHERE story_id=? AND lang=?",
                    (result.get("error") or "dubbing_failed", now, story_id, lang),
                )
                conn.commit()
                return jsonify({"ok": True, "status": "failed", "error": result.get("error") or "dubbing_failed"})

            conn.execute(
                "UPDATE jobs SET progress=?, updated_at=? WHERE story_id=? AND lang=?",
                (result.get("progress", 0), now, story_id, lang),
            )
            conn.commit()
            return jsonify({"ok": True, "status": "processing", "progress": result.get("progress", 0)})
        except Exception as exc:
            conn.rollback()
            return jsonify({"ok": False, "error": "dubbing_failed", "message": str(exc)}), 200
        finally:
            conn.close()


@dubbing_bp.route("/api/stories/audio/<path:story_id>/<lang>")
def serve_audio(story_id: str, lang: str):
    mp3 = DUBBED_DIR / story_id / f"{lang}.mp3"
    if not mp3.exists():
        return jsonify({"ok": False, "error": "not_found"}), 404
    return send_file(mp3, mimetype="audio/mpeg", conditional=True)
