"""Wari Walk - Dindi server.

A tiny Flask + SQLite server for the shared "dindi" (family and friends group).

How it works
------------
- Every app install makes a random device id (stored on the phone).
- Every user has one permanent invite code (8 characters).
- A user's dindi = the user + everyone they have invited or been invited by.
  Inviting is two-way: when B joins A's link, B is added to A's dindi and
  A is added to B's dindi.
- The app sends only the user's name and distance in km. No step data.

Endpoints
---------
GET  /                          health check
POST /api/dindi/sync            create/update user (name, km), return dindi
POST /api/dindi/invite          create/return the user's invite link
GET  /api/dindi/invite/<code>   look up who owns an invite code
POST /api/dindi/join            join via invite code (adds both ways)
POST /api/dindi/cheer           send a voice cheer to someone in your dindi
GET  /api/dindi/cheers          list cheers received and sent by a device
GET  /api/dindi/cheer/<id>/audio  the audio file of a cheer
POST /api/dindi/cheer/<id>/heard  mark a received cheer as heard
POST /api/stories/dub           start dubbing a Marathi story into another language
GET  /api/stories/dub           check a dub (polls Sarvam Dubbing, caches the result)
GET  /api/stories/audio/<story>/<lang>  the dubbed audio file
POST /api/assistant/ask         voice assistant: Saaras STT -> Prism triage -> 105B reply -> Bulbul TTS
GET  /api/assistant/audio/<name>  the spoken reply (temporary file)
GET  /join/<code>               landing page that opens the app (wariwalk://join/<code>)

Run locally:   python app.py
On PythonAnywhere: see README.md
"""

import base64
import io
import json
import os
import re
import secrets
import sqlite3
import struct
import time
import urllib.error
import urllib.request
import wave
from html import escape

from flask import Flask, g, jsonify, render_template_string, request

try:
    import lameenc  # WAV -> MP3 for dubbed stories
except ImportError:  # pragma: no cover - optional, falls back to serving WAV
    lameenc = None

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("WARI_DB") or os.path.join(BASE_DIR, "dindi.db")
PUBLIC_URL = os.environ.get("WARI_PUBLIC_URL", "").rstrip("/")

# Sarvam Dubbing (on-demand story translation)
SARVAM_API_KEY = os.environ.get("SARVAM_API_KEY", "").strip()
SARVAM_BASE = "https://api.sarvam.ai"
DUB_BUDGET_MINUTES = float(os.environ.get("DUB_BUDGET_MINUTES", "20"))
DUB_AUDIO_DIR = os.environ.get("DUB_AUDIO_DIR") or os.path.join(BASE_DIR, "audio", "mr")
DUB_OUT_DIR = os.environ.get("DUB_OUT_DIR") or os.path.join(BASE_DIR, "dubbed")
MANIFEST_PATH = os.path.join(BASE_DIR, "stories_manifest.json")
# App language code -> Sarvam Dubbing target language code (Odia is or-IN here)
DUB_LANGS = {
    "hi": "hi-IN",
    "bn": "bn-IN",
    "gu": "gu-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "od": "or-IN",
    "pa": "pa-IN",
    "ta": "ta-IN",
    "te": "te-IN",
    "en": "en-IN",
}

# Sarvam voice assistant (Saaras STT + Prism triage + 105B chat + Bulbul TTS)
ASSISTANT_MODEL = os.environ.get("ASSISTANT_MODEL", "sarvam-105b-conversations")
ASSISTANT_DAILY_LIMIT = int(os.environ.get("ASSISTANT_DAILY_LIMIT", "100"))
ASSISTANT_AUDIO_DIR = os.environ.get("ASSISTANT_AUDIO_DIR") or os.path.join(BASE_DIR, "assistant_audio")
ASSISTANT_AUDIO_TTL = 900  # seconds a spoken reply is kept on disk
ASSISTANT_FLAG_THRESHOLD = 0.35  # Prism probability above which we suggest calling family
MAX_ASSISTANT_AUDIO_BYTES = 4 * 1024 * 1024  # 4 MB voice question (about 25 seconds)
ASSISTANT_LANGS = {
    "mr": "mr-IN",
    "hi": "hi-IN",
    "bn": "bn-IN",
    "gu": "gu-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "od": "od-IN",
    "pa": "pa-IN",
    "ta": "ta-IN",
    "te": "te-IN",
    "en": "en-IN",
}
ASSISTANT_LANG_NAMES = {
    "mr": "Marathi",
    "hi": "Hindi",
    "bn": "Bengali",
    "gu": "Gujarati",
    "kn": "Kannada",
    "ml": "Malayalam",
    "od": "Odia",
    "pa": "Punjabi",
    "ta": "Tamil",
    "te": "Telugu",
    "en": "English",
}
# Bulbul v4 Flash persona voices (warm female voices, one per language)
ASSISTANT_SPEAKERS = {
    "mr": "neha_mr_narration",
    "hi": "aparna_hi_customer",
    "bn": "roopa_bn_conversational",
    "gu": "pooja_gu_conversational",
    "kn": "chaitra_kn_conversation",
    "ml": "anagha_ml_companion",
    "od": "rashmita_or_companion",
    "pa": "harpreet_pa_narration",
    "ta": "meenakshi_ta_narration",
    "te": "sravani_te_companion",
    "en": "aparna_en_companion",
}

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I
CODE_LENGTH = 8
MAX_KM = 1000.0
NAME_MAX = 40
DEVICE_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
MAX_CHEER_BYTES = 2 * 1024 * 1024  # 2 MB per voice cheer
CHEER_MAX_AGE_DAYS = 30

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # upload limit (voice question or cheer)


# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------

def init_db():
    db = sqlite3.connect(DB_PATH)
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            device_id   TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            km          REAL NOT NULL DEFAULT 0,
            invite_code TEXT NOT NULL UNIQUE,
            created_at  INTEGER NOT NULL,
            updated_at  INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS edges (
            a          TEXT NOT NULL,
            b          TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            PRIMARY KEY (a, b)
        );
        CREATE TABLE IF NOT EXISTS cheers (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            from_id    TEXT NOT NULL,
            to_id      TEXT NOT NULL,
            mime       TEXT NOT NULL,
            data       BLOB NOT NULL,
            created_at INTEGER NOT NULL,
            heard_at   INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_cheers_to ON cheers (to_id, id);
        CREATE INDEX IF NOT EXISTS idx_cheers_from ON cheers (from_id, id);
        CREATE TABLE IF NOT EXISTS story_dubs (
            story_id   TEXT NOT NULL,
            lang       TEXT NOT NULL,
            status     TEXT NOT NULL,
            job_id     TEXT,
            file       TEXT,
            text       TEXT,
            error      TEXT,
            minutes    REAL NOT NULL DEFAULT 0,
            progress   INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (story_id, lang)
        );
        CREATE TABLE IF NOT EXISTS assistant_usage (
            device_id TEXT NOT NULL,
            day       TEXT NOT NULL,
            count     INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (device_id, day)
        );
        """
    )
    db.commit()
    db.close()


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def read_json():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def err(message, status=400):
    return jsonify({"ok": False, "error": message}), status


def clean_name(value):
    if not isinstance(value, str):
        return None
    name = " ".join(value.split())
    if not name or len(name) > NAME_MAX:
        return None
    return name


def clean_km(value):
    try:
        km = float(value)
    except (TypeError, ValueError):
        return None
    if km != km or km < 0:  # NaN or negative
        return None
    return min(km, MAX_KM)


def new_code(db):
    while True:
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
        if not db.execute("SELECT 1 FROM users WHERE invite_code = ?", (code,)).fetchone():
            return code


def upsert_user(db, device_id, name, km):
    """Create or update a user. Returns the user row, or None if a new user has no name."""
    now = int(time.time())
    row = db.execute("SELECT * FROM users WHERE device_id = ?", (device_id,)).fetchone()
    if row is None:
        if not name:
            return None
        db.execute(
            "INSERT INTO users (device_id, name, km, invite_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (device_id, name, km, new_code(db), now, now),
        )
    else:
        db.execute(
            "UPDATE users SET name = ?, km = ?, updated_at = ? WHERE device_id = ?",
            (name or row["name"], row["km"] if km is None else km, now, device_id),
        )
    return db.execute("SELECT * FROM users WHERE device_id = ?", (device_id,)).fetchone()


def members_of(db, device_id):
    """The user plus everyone linked to them, self first, then by km (highest first)."""
    rows = db.execute(
        """
        SELECT device_id, name, km FROM users
        WHERE device_id = ?
           OR device_id IN (SELECT b FROM edges WHERE a = ?)
           OR device_id IN (SELECT a FROM edges WHERE b = ?)
        """,
        (device_id, device_id, device_id),
    ).fetchall()
    members = [
        {
            "id": r["device_id"],
            "name": r["name"],
            "km": round(r["km"], 1),
            "me": r["device_id"] == device_id,
        }
        for r in rows
    ]
    members.sort(key=lambda m: (not m["me"], -m["km"], m["name"].lower()))
    return members


def invite_link(code):
    base = PUBLIC_URL or request.host_url.rstrip("/")
    return f"{base}/join/{code}"


def cheer_url(cheer_id):
    base = PUBLIC_URL or request.host_url.rstrip("/")
    return f"{base}/api/dindi/cheer/{cheer_id}/audio"


def user_json(row):
    return {"id": row["device_id"], "name": row["name"], "km": round(row["km"], 1)}


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------

@app.after_request
def add_cors(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


@app.get("/")
def health():
    return jsonify({"ok": True, "service": "wari-walk-dindi"})


@app.post("/api/dindi/sync")
def sync():
    data = read_json()
    device_id = data.get("deviceId")
    if not isinstance(device_id, str) or not DEVICE_RE.match(device_id):
        return err("invalid_device")
    raw_name = data.get("name")
    name = clean_name(raw_name) if raw_name is not None else None
    if raw_name is not None and name is None:
        return err("invalid_name")
    km = clean_km(data.get("km", 0))
    if km is None:
        return err("invalid_km")

    db = get_db()
    user = upsert_user(db, device_id, name, km)
    if user is None:
        return err("name_required")
    db.commit()
    return jsonify(
        {
            "ok": True,
            "me": user_json(user),
            "inviteCode": user["invite_code"],
            "inviteLink": invite_link(user["invite_code"]),
            "members": members_of(db, device_id),
        }
    )


@app.post("/api/dindi/invite")
def invite():
    data = read_json()
    device_id = data.get("deviceId")
    if not isinstance(device_id, str) or not DEVICE_RE.match(device_id):
        return err("invalid_device")
    raw_name = data.get("name")
    name = clean_name(raw_name) if raw_name is not None else None
    if raw_name is not None and name is None:
        return err("invalid_name")
    km = clean_km(data.get("km", 0))
    if km is None:
        return err("invalid_km")

    db = get_db()
    user = upsert_user(db, device_id, name, km)
    if user is None:
        return err("name_required")
    db.commit()
    return jsonify(
        {
            "ok": True,
            "code": user["invite_code"],
            "link": invite_link(user["invite_code"]),
            "members": members_of(db, device_id),
        }
    )


@app.get("/api/dindi/invite/<code>")
def lookup_invite(code):
    code = code.strip().upper()
    row = get_db().execute(
        "SELECT device_id, name FROM users WHERE invite_code = ?", (code,)
    ).fetchone()
    if row is None:
        return err("not_found", 404)
    return jsonify({"ok": True, "code": code, "referrerName": row["name"]})


@app.post("/api/dindi/join")
def join():
    data = read_json()
    code = data.get("code")
    device_id = data.get("deviceId")
    name = clean_name(data.get("name"))
    km = clean_km(data.get("km", 0))

    if not isinstance(code, str) or not code.strip():
        return err("invalid_code")
    if not isinstance(device_id, str) or not DEVICE_RE.match(device_id):
        return err("invalid_device")
    if name is None:
        return err("invalid_name")
    if km is None:
        return err("invalid_km")

    db = get_db()
    referrer = db.execute(
        "SELECT device_id, name FROM users WHERE invite_code = ?", (code.strip().upper(),)
    ).fetchone()
    if referrer is None:
        return err("not_found", 404)

    user = upsert_user(db, device_id, name, km)
    already = referrer["device_id"] == device_id
    if not already:
        a, b = sorted((referrer["device_id"], device_id))
        db.execute(
            "INSERT OR IGNORE INTO edges (a, b, created_at) VALUES (?, ?, ?)",
            (a, b, int(time.time())),
        )
    db.commit()
    return jsonify(
        {
            "ok": True,
            "already": already,
            "referrer": {"name": referrer["name"]},
            "me": user_json(user),
            "members": members_of(db, device_id),
        }
    )


# ---------------------------------------------------------------------------
# Voice cheers
# ---------------------------------------------------------------------------

@app.post("/api/dindi/cheer")
def send_cheer():
    from_id = request.form.get("fromId")
    to_id = request.form.get("toId")
    audio = request.files.get("audio")

    if not isinstance(from_id, str) or not DEVICE_RE.match(from_id):
        return err("invalid_device")
    if not isinstance(to_id, str) or not DEVICE_RE.match(to_id):
        return err("invalid_device")
    if from_id == to_id:
        return err("invalid_target")
    if audio is None:
        return err("missing_audio")

    mime = (audio.mimetype or "").lower()
    if not mime.startswith("audio/"):
        return err("invalid_audio")
    data = audio.read(MAX_CHEER_BYTES + 1)
    if len(data) < 100 or len(data) > MAX_CHEER_BYTES:
        return err("invalid_audio_size")

    db = get_db()
    a, b = sorted((from_id, to_id))
    linked = db.execute("SELECT 1 FROM edges WHERE a = ? AND b = ?", (a, b)).fetchone()
    if linked is None:
        return err("not_in_dindi", 403)

    now = int(time.time())
    db.execute("DELETE FROM cheers WHERE created_at < ?", (now - CHEER_MAX_AGE_DAYS * 86400,))
    cur = db.execute(
        "INSERT INTO cheers (from_id, to_id, mime, data, created_at) VALUES (?, ?, ?, ?, ?)",
        (from_id, to_id, mime, sqlite3.Binary(data), now),
    )
    db.commit()
    return jsonify({"ok": True, "id": cur.lastrowid})


@app.get("/api/dindi/cheers")
def list_cheers():
    device_id = request.args.get("deviceId")
    if not isinstance(device_id, str) or not DEVICE_RE.match(device_id):
        return err("invalid_device")

    db = get_db()
    received = db.execute(
        """
        SELECT c.id, c.from_id, c.created_at, c.heard_at, u.name AS from_name
        FROM cheers c JOIN users u ON u.device_id = c.from_id
        WHERE c.to_id = ? ORDER BY c.id DESC LIMIT 50
        """,
        (device_id,),
    ).fetchall()
    sent = db.execute(
        """
        SELECT c.id, c.to_id, c.created_at, c.heard_at, u.name AS to_name
        FROM cheers c JOIN users u ON u.device_id = c.to_id
        WHERE c.from_id = ? ORDER BY c.id DESC LIMIT 50
        """,
        (device_id,),
    ).fetchall()
    return jsonify(
        {
            "ok": True,
            "received": [
                {
                    "id": r["id"],
                    "fromId": r["from_id"],
                    "fromName": r["from_name"],
                    "createdAt": r["created_at"],
                    "heard": r["heard_at"] is not None,
                    "url": cheer_url(r["id"]),
                }
                for r in received
            ],
            "sent": [
                {
                    "id": r["id"],
                    "toId": r["to_id"],
                    "toName": r["to_name"],
                    "createdAt": r["created_at"],
                    "heard": r["heard_at"] is not None,
                    "url": cheer_url(r["id"]),
                }
                for r in sent
            ],
        }
    )


@app.get("/api/dindi/cheer/<int:cheer_id>/audio")
def cheer_audio(cheer_id):
    row = get_db().execute("SELECT mime, data FROM cheers WHERE id = ?", (cheer_id,)).fetchone()
    if row is None:
        return err("not_found", 404)
    response = app.response_class(bytes(row["data"]), mimetype=row["mime"])
    response.headers["Cache-Control"] = "private, max-age=3600"
    return response


@app.post("/api/dindi/cheer/<int:cheer_id>/heard")
def cheer_heard(cheer_id):
    data = read_json()
    device_id = data.get("deviceId")
    if not isinstance(device_id, str) or not DEVICE_RE.match(device_id):
        return err("invalid_device")

    db = get_db()
    row = db.execute("SELECT to_id, heard_at FROM cheers WHERE id = ?", (cheer_id,)).fetchone()
    if row is None:
        return err("not_found", 404)
    if row["to_id"] != device_id:
        return err("not_yours", 403)
    if row["heard_at"] is None:
        db.execute("UPDATE cheers SET heard_at = ? WHERE id = ?", (int(time.time()), cheer_id))
        db.commit()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# On-demand story dubbing (Sarvam Dubbing API)
# ---------------------------------------------------------------------------

def load_manifest():
    try:
        with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def http_request(method, url, body=None, headers=None, raw=None, timeout=120):
    """Small HTTP helper. Returns (status, json_or_bytes_or_error_dict)."""
    hdrs = dict(headers or {})
    data = raw
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        hdrs.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = resp.read()
            try:
                return resp.status, json.loads(payload.decode("utf-8"))
            except ValueError:
                return resp.status, payload
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read().decode("utf-8", "replace")[:500]}
    except Exception as e:  # network / timeout
        return 0, {"error": str(e)}


def parse_srt(srt):
    """Turn an SRT file into one flowing paragraph of translated text."""
    lines = []
    for block in re.split(r"\n\s*\n", srt.replace("\r\n", "\n").strip()):
        parts = [p.strip() for p in block.split("\n") if p.strip()]
        if parts and parts[0].isdigit():
            parts = parts[1:]
        if parts and "-->" in parts[0]:
            parts = parts[1:]
        if parts:
            lines.append(" ".join(parts))
    return " ".join(lines).strip()


def wav_to_mp3(wav_bytes, bitrate=48):
    """Convert a WAV (any channels / 16 or 24 bit) to a small mono MP3."""
    if lameenc is None:
        raise RuntimeError("lameenc_not_installed")
    with wave.open(io.BytesIO(wav_bytes), "rb") as w:
        channels = w.getnchannels()
        width = w.getsampwidth()
        rate = w.getframerate()
        raw = w.readframes(w.getnframes())

    if width == 3:  # 24-bit little-endian signed
        n = len(raw) // 3
        samples = []
        for i in range(0, n, channels):
            total = 0
            for c in range(channels):
                j = (i + c) * 3
                v = raw[j] | (raw[j + 1] << 8) | (raw[j + 2] << 16)
                if v & 0x800000:
                    v -= 0x1000000
                total += v >> 8
            samples.append(total // channels)
        pcm = struct.pack("<" + "h" * len(samples), *samples)
    elif width == 2:
        if channels == 1:
            pcm = raw
        else:
            vals = struct.unpack("<" + "h" * (len(raw) // 2), raw)
            mono = [sum(vals[i : i + channels]) // channels for i in range(0, len(vals), channels)]
            pcm = struct.pack("<" + "h" * len(mono), *mono)
    else:
        raise ValueError(f"unsupported sample width {width}")

    encoder = lameenc.Encoder()
    encoder.set_bit_rate(bitrate)
    encoder.set_in_sample_rate(rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    return encoder.encode(pcm) + encoder.flush()


def story_audio_url(story_id, lang):
    base = PUBLIC_URL or request.host_url.rstrip("/")
    return f"{base}/api/stories/audio/{story_id}/{lang}"


def create_dub_job(story_id, lang):
    """Create a Sarvam dubbing job, upload the Marathi MP3, and start it."""
    source = os.path.join(DUB_AUDIO_DIR, story_id + ".mp3")
    if not os.path.isfile(source):
        raise RuntimeError("source_audio_missing")
    headers = {"api-subscription-key": SARVAM_API_KEY}
    body = {
        "src_lang": "mr-IN",
        "target_langs": [DUB_LANGS[lang]],
        "export_options": ["audio", "srt"],
        "voice_cloning": True,
        "num_speakers": 1,
        "register": "classic-colloquial",
        "editor_flow": False,
        "job_name": "wari-" + story_id.replace("/", "_") + "-" + lang,
    }
    status, resp = http_request("POST", SARVAM_BASE + "/dubbing/jobs", body=body, headers=headers)
    if status != 200 or not isinstance(resp, dict) or "data" not in resp:
        raise RuntimeError(f"create_failed_{status}")
    job_id = resp["data"]["job_id"]
    upload_url = resp["data"]["upload_url"]

    with open(source, "rb") as f:
        audio = f.read()
    status, _ = http_request(
        "PUT",
        upload_url,
        raw=audio,
        headers={"Content-Type": "audio/mpeg", "x-ms-blob-type": "BlockBlob"},
        timeout=180,
    )
    if status not in (200, 201):
        raise RuntimeError(f"upload_failed_{status}")

    status, resp = http_request("POST", SARVAM_BASE + f"/dubbing/jobs/{job_id}/start", headers=headers)
    if status != 200:
        raise RuntimeError(f"start_failed_{status}")
    return job_id


def refresh_dub(db, row):
    """Ask Sarvam for the job status; download and cache the audio when ready."""
    story_id, lang = row["story_id"], row["lang"]
    job_id = row["job_id"]
    headers = {"api-subscription-key": SARVAM_API_KEY}
    now = int(time.time())

    status, resp = http_request("GET", SARVAM_BASE + f"/dubbing/jobs/{job_id}/live-status", headers=headers)
    if status != 200 or not isinstance(resp, dict):
        return row
    data = resp.get("data", {}) or {}
    state = data.get("status")
    progress = int(data.get("progress") or 0)

    if state in ("failed", "error"):
        db.execute(
            "UPDATE story_dubs SET status='failed', error=?, updated_at=? WHERE story_id=? AND lang=?",
            (str(data.get("error_message") or state)[:300], now, story_id, lang),
        )
        db.commit()
    elif state != "completed":
        if progress != (row["progress"] or 0):
            db.execute(
                "UPDATE story_dubs SET progress=?, updated_at=? WHERE story_id=? AND lang=?",
                (progress, now, story_id, lang),
            )
            db.commit()
    else:
        status, resp = http_request(
            "GET", SARVAM_BASE + f"/dubbing/jobs/{job_id}/export-status?limit=20", headers=headers
        )
        exports = (resp.get("data", {}) or {}).get("exports", []) if isinstance(resp, dict) else []
        audio_export = next(
            (
                e
                for e in exports
                if e.get("export_type") in ("audio", "audio_vocals")
                and e.get("status") == "completed"
                and e.get("download_url")
            ),
            None,
        )
        srt_export = next(
            (
                e
                for e in exports
                if e.get("export_type") == "srt" and e.get("status") == "completed" and e.get("download_url")
            ),
            None,
        )
        if audio_export:
            status, audio_bytes = http_request("GET", audio_export["download_url"], timeout=180)
            if status == 200 and isinstance(audio_bytes, (bytes, bytearray)):
                ext = "mp3"
                try:
                    out_bytes = wav_to_mp3(bytes(audio_bytes))
                except Exception:
                    out_bytes = bytes(audio_bytes)
                    ext = "wav"
                out_dir = os.path.join(DUB_OUT_DIR, story_id)
                os.makedirs(out_dir, exist_ok=True)
                with open(os.path.join(out_dir, f"{lang}.{ext}"), "wb") as f:
                    f.write(out_bytes)
                text = None
                if srt_export:
                    status, srt_bytes = http_request("GET", srt_export["download_url"], timeout=60)
                    if status == 200 and isinstance(srt_bytes, (bytes, bytearray)):
                        text = parse_srt(bytes(srt_bytes).decode("utf-8", "replace"))
                db.execute(
                    "UPDATE story_dubs SET status='done', file=?, text=?, error=NULL, progress=100, updated_at=? "
                    "WHERE story_id=? AND lang=?",
                    (f"{story_id}/{lang}.{ext}", text, now, story_id, lang),
                )
                db.commit()

    return db.execute("SELECT * FROM story_dubs WHERE story_id=? AND lang=?", (story_id, lang)).fetchone()


@app.post("/api/stories/dub")
def story_dub_request():
    if not SARVAM_API_KEY:
        return err("dubbing_not_configured", 503)
    data = read_json()
    story_id = data.get("storyId")
    lang = data.get("lang")
    manifest = load_manifest()
    if not isinstance(story_id, str) or story_id not in manifest:
        return err("unknown_story", 404)
    if lang not in DUB_LANGS:
        return err("unsupported_language")

    db = get_db()
    row = db.execute("SELECT * FROM story_dubs WHERE story_id=? AND lang=?", (story_id, lang)).fetchone()
    if row is not None and row["status"] == "done":
        return jsonify({"ok": True, "status": "done", "url": story_audio_url(story_id, lang), "text": row["text"]})
    if row is not None and row["status"] == "processing":
        return jsonify({"ok": True, "status": "processing", "progress": row["progress"] or 0})

    minutes = float(manifest[story_id].get("minutes") or 0)
    used = db.execute(
        "SELECT COALESCE(SUM(minutes), 0) AS m FROM story_dubs WHERE status IN ('processing', 'done')"
    ).fetchone()["m"]
    if used + minutes > DUB_BUDGET_MINUTES:
        return err("budget_exceeded", 429)

    try:
        job_id = create_dub_job(story_id, lang)
    except Exception as e:
        return err(str(e) or "dubbing_failed", 502)

    now = int(time.time())
    if row is not None:
        db.execute(
            "UPDATE story_dubs SET status='processing', job_id=?, error=NULL, progress=0, minutes=?, updated_at=? "
            "WHERE story_id=? AND lang=?",
            (job_id, minutes, now, story_id, lang),
        )
    else:
        db.execute(
            "INSERT INTO story_dubs (story_id, lang, status, job_id, minutes, progress, created_at, updated_at) "
            "VALUES (?, ?, 'processing', ?, ?, 0, ?, ?)",
            (story_id, lang, job_id, minutes, now, now),
        )
    db.commit()
    return jsonify({"ok": True, "status": "processing", "progress": 0})


@app.get("/api/stories/dub")
def story_dub_status():
    story_id = request.args.get("storyId")
    lang = request.args.get("lang")
    if not isinstance(story_id, str) or not story_id:
        return err("invalid_story")
    if lang not in DUB_LANGS:
        return err("unsupported_language")

    db = get_db()
    row = db.execute("SELECT * FROM story_dubs WHERE story_id=? AND lang=?", (story_id, lang)).fetchone()
    if row is None:
        return jsonify({"ok": True, "status": "none"})
    if row["status"] == "processing" and SARVAM_API_KEY:
        row = refresh_dub(db, row)
    if row["status"] == "done":
        return jsonify({"ok": True, "status": "done", "url": story_audio_url(story_id, lang), "text": row["text"]})
    if row["status"] == "failed":
        return jsonify({"ok": True, "status": "failed", "error": row["error"] or "failed"})
    return jsonify({"ok": True, "status": "processing", "progress": row["progress"] or 0})


@app.get("/api/stories/audio/<path:story_id>/<lang>")
def story_audio(story_id, lang):
    if lang not in DUB_LANGS:
        return err("not_found", 404)
    root = os.path.realpath(DUB_OUT_DIR)
    for ext, mime in (("mp3", "audio/mpeg"), ("wav", "audio/wav")):
        path = os.path.realpath(os.path.join(root, story_id, f"{lang}.{ext}"))
        if path.startswith(root + os.sep) and os.path.isfile(path):
            with open(path, "rb") as f:
                data = f.read()
            response = app.response_class(data, mimetype=mime)
            response.headers["Cache-Control"] = "public, max-age=86400"
            return response
    return err("not_found", 404)


# ---------------------------------------------------------------------------
# Voice assistant (Saaras STT + Prism triage + Sarvam 105B + Bulbul TTS)
# ---------------------------------------------------------------------------

PRISM_QUESTIONS = {
    "urgent": {
        "type": "noul",
        "instructions": (
            "Is the speaker describing a medical emergency or immediate danger right now "
            "(for example chest pain, trouble breathing, a fall, heavy bleeding, fainting, "
            "suicidal thoughts, or feeling unsafe)?"
        ),
    },
    "category": {
        "type": "choice",
        "instructions": "What is the speaker mainly asking about or expressing?",
        "criteria": {
            "emergency": "A medical emergency or immediate danger right now.",
            "distress": "Feeling very sad, lonely, scared, hopeless, or emotionally unwell, but not an immediate emergency.",
            "health": "A health or body problem such as pain, tiredness, dizziness, or illness.",
            "fitness": "Walking, exercise, steps, diet, or keeping fit.",
            "smalltalk": "A friendly greeting, thanks, or casual chat.",
            "other": "Anything else.",
        },
    },
    "severity": {
        "type": "score",
        "instructions": "How serious is the speaker's situation?",
        "criteria": ["no concern", "mild", "moderate", "serious", "emergency"],
    },
    "call_family": {
        "type": "noul",
        "instructions": "Should the app strongly recommend that the speaker call a trusted family member or friend right now?",
    },
}


def parse_json_field(raw, default):
    if not isinstance(raw, str) or not raw:
        return default
    try:
        value = json.loads(raw)
    except ValueError:
        return default
    return value if isinstance(value, type(default)) else default


def multipart_body(fields, files):
    """Build a multipart/form-data body for urllib. Returns (bytes, content_type)."""
    boundary = "----wari" + secrets.token_hex(12)
    parts = []
    for name, value in fields.items():
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode("utf-8")
        )
    for name, filename, mime, data in files:
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\n'
            f"Content-Type: {mime}\r\n\r\n".encode("utf-8")
            + data
            + b"\r\n"
        )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def sarvam_headers():
    return {"api-subscription-key": SARVAM_API_KEY}


def transcribe_audio(audio_bytes, mime, lang):
    """Speech to text with Saaras v4. Returns the transcript."""
    ext = "webm" if "webm" in mime else "wav" if "wav" in mime else "mp3" if "mpeg" in mime else "3gp" if "3gpp" in mime else "m4a"
    body, content_type = multipart_body(
        {
            "model": "saaras:v4",
            "mode": "transcribe",
            "language_code": ASSISTANT_LANGS.get(lang, "unknown"),
        },
        [("file", f"voice.{ext}", mime, audio_bytes)],
    )
    headers = dict(sarvam_headers())
    headers["Content-Type"] = content_type
    status, resp = http_request("POST", SARVAM_BASE + "/speech-to-text", raw=body, headers=headers, timeout=60)
    if status != 200 or not isinstance(resp, dict) or not isinstance(resp.get("transcript"), str):
        raise RuntimeError(f"stt_failed_{status}")
    return resp["transcript"].strip()


def prism_triage(transcript, lang, mood, context):
    """Ask Sarvam Prism whether the speaker may need help. Never raises."""
    state = {
        "transcript": transcript,
        "language": ASSISTANT_LANG_NAMES.get(lang, "Marathi"),
        "mood_today": mood or "not_asked",
        "walker": context or {},
    }
    body = {"model": "sarvam-prism", "state": state, "questions": PRISM_QUESTIONS}
    status, resp = http_request("POST", SARVAM_BASE + "/v2/systemone", body=body, headers=sarvam_headers(), timeout=30)
    if status != 200 or not isinstance(resp, dict) or not isinstance(resp.get("answers"), dict):
        return {"available": False, "urgent": 0.0, "callFamily": False, "category": "other", "severity": 0.0, "probabilities": {}}
    ans = resp["answers"]
    urgent = float((ans.get("urgent") or {}).get("noul") or 0)
    call_family = float((ans.get("call_family") or {}).get("noul") or 0)
    cat = ans.get("category") or {}
    category = cat.get("choice") or "other"
    probs = cat.get("probabilities") or {}
    severity = float((ans.get("severity") or {}).get("score") or 0)
    flag = (
        urgent >= ASSISTANT_FLAG_THRESHOLD
        or call_family >= ASSISTANT_FLAG_THRESHOLD
        or (category == "emergency" and float(probs.get("emergency") or 0) >= ASSISTANT_FLAG_THRESHOLD)
    )
    return {
        "available": True,
        "urgent": round(urgent, 3),
        "callFamily": flag,
        "category": category,
        "severity": round(severity, 2),
        "probabilities": {k: round(float(v), 3) for k, v in probs.items()},
    }


def assistant_system_prompt(lang, context, triage, trusted_name):
    parts = [
        "You are Wari Walk's kind voice assistant for an elderly woman walking a virtual Pandharpur Wari "
        "from Alandi to Pandharpur in Maharashtra.",
        f"Always reply in {ASSISTANT_LANG_NAMES.get(lang, 'Marathi')} using simple, warm, respectful words, like a caring granddaughter.",
        "The user is an elderly woman: use respectful feminine verb forms (for example Marathi 'तुम्ही चालली आहात', Hindi 'आप चली हैं').",
        "Keep the reply to 2 or 3 short sentences (under 45 words). Do not use lists, markdown or emojis.",
        "You can help with walking, fitness, tiredness, food, water, rest and encouragement.",
        "Never diagnose an illness, never name medicines and never suggest medical treatment. "
        "For health problems, suggest rest, water or gentle walking, and say to see a doctor if it continues.",
        "If it is an emergency, tell her to call her trusted person or 112 right away.",
    ]
    if trusted_name:
        parts.append(
            f"Her trusted person is {trusted_name}. Mention {trusted_name} only if she asks for help, "
            "feels unwell, or the safety check flagged it."
        )
    bits = []
    if context:
        if context.get("km") is not None:
            bits.append(f"distance walked so far: {context['km']} km")
        if context.get("stepsToday") is not None:
            bits.append(f"steps today: {context['stepsToday']}")
        if context.get("nextStop"):
            bits.append(f"next stop: {context['nextStop']}")
        if context.get("days") is not None:
            bits.append(f"day of the Wari: {context['days']}")
    if bits:
        parts.append("Her walk today: " + "; ".join(bits) + ". Use these exact numbers when she asks about her walk.")
    if triage.get("callFamily"):
        parts.append("A safety check flagged that she may need help now: gently and clearly tell her to call her trusted person right now.")
    return " ".join(parts)


def assistant_reply(transcript, lang, history, context, triage, trusted_name):
    """Chat reply from Sarvam 105B (conversational variant)."""
    messages = [{"role": "system", "content": assistant_system_prompt(lang, context, triage, trusted_name)}]
    for m in (history or [])[-6:]:
        if isinstance(m, dict) and m.get("role") in ("user", "assistant") and isinstance(m.get("content"), str) and m["content"].strip():
            messages.append({"role": m["role"], "content": m["content"][:1000]})
    messages.append({"role": "user", "content": transcript})
    body = {"model": ASSISTANT_MODEL, "messages": messages, "max_tokens": 300, "temperature": 0.6}
    status, resp = http_request("POST", SARVAM_BASE + "/v2/chat/completions", body=body, headers=sarvam_headers(), timeout=60)
    if status != 200 or not isinstance(resp, dict):
        raise RuntimeError(f"chat_failed_{status}")
    try:
        content = resp["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise RuntimeError("chat_failed")
    content = (content or "").strip()
    if not content:
        raise RuntimeError("chat_empty")
    return content


def cleanup_assistant_audio():
    try:
        now = time.time()
        for name in os.listdir(ASSISTANT_AUDIO_DIR):
            path = os.path.join(ASSISTANT_AUDIO_DIR, name)
            if os.path.isfile(path) and now - os.path.getmtime(path) > ASSISTANT_AUDIO_TTL:
                os.remove(path)
    except OSError:
        pass


def speak_reply(text, lang):
    """Text to speech with Bulbul v4 Flash. Returns the saved file name, or None."""
    body = {
        "model": "bulbul:v4-flash",
        "text": text[:2500],
        "language_code": ASSISTANT_LANGS[lang],
        "speaker": ASSISTANT_SPEAKERS[lang],
        "pace": 0.9,
        "output_audio_codec": "mp3",
        "speech_sample_rate": 22050,
        "enable_preprocessing": True,
    }
    status, resp = http_request("POST", SARVAM_BASE + "/text-to-speech", body=body, headers=sarvam_headers(), timeout=60)
    if status != 200 or not isinstance(resp, dict) or not resp.get("audios"):
        return None
    try:
        audio = base64.b64decode(resp["audios"][0])
    except Exception:
        return None
    if not audio:
        return None
    os.makedirs(ASSISTANT_AUDIO_DIR, exist_ok=True)
    cleanup_assistant_audio()
    name = secrets.token_hex(16) + ".mp3"
    with open(os.path.join(ASSISTANT_AUDIO_DIR, name), "wb") as f:
        f.write(audio)
    return name


@app.post("/api/assistant/ask")
def assistant_ask():
    if not SARVAM_API_KEY:
        return err("assistant_not_configured", 503)

    audio = request.files.get("audio")
    if audio is not None or request.mimetype == "multipart/form-data":
        device_id = request.form.get("deviceId")
        lang = request.form.get("lang")
        text = (request.form.get("text") or "").strip()
        history = parse_json_field(request.form.get("history"), [])
        context = parse_json_field(request.form.get("context"), {})
        trusted_name = (request.form.get("trustedName") or "").strip()[:40]
        mood = (request.form.get("mood") or "").strip()[:20]
        audio_bytes = None
        mime = ""
        if audio is not None:
            mime = (audio.mimetype or "").lower()
            if not mime.startswith("audio/"):
                return err("invalid_audio")
            audio_bytes = audio.read(MAX_ASSISTANT_AUDIO_BYTES + 1)
            if len(audio_bytes) < 100 or len(audio_bytes) > MAX_ASSISTANT_AUDIO_BYTES:
                return err("invalid_audio_size")
    else:
        data = read_json()
        device_id = data.get("deviceId")
        lang = data.get("lang")
        text = data.get("text").strip() if isinstance(data.get("text"), str) else ""
        history = data.get("history") if isinstance(data.get("history"), list) else []
        context = data.get("context") if isinstance(data.get("context"), dict) else {}
        trusted_name = data.get("trustedName").strip()[:40] if isinstance(data.get("trustedName"), str) else ""
        mood = data.get("mood").strip()[:20] if isinstance(data.get("mood"), str) else ""
        audio_bytes = None
        mime = ""

    if not isinstance(device_id, str) or not DEVICE_RE.match(device_id):
        return err("invalid_device")
    if lang not in ASSISTANT_LANGS:
        return err("unsupported_language")
    if audio_bytes is None and not text:
        return err("missing_input")
    text = text[:1000]

    db = get_db()
    day = time.strftime("%Y-%m-%d", time.gmtime())
    row = db.execute("SELECT count FROM assistant_usage WHERE device_id=? AND day=?", (device_id, day)).fetchone()
    if row is not None and row["count"] >= ASSISTANT_DAILY_LIMIT:
        return err("assistant_limit", 429)

    if audio_bytes is not None:
        try:
            transcript = transcribe_audio(audio_bytes, mime, lang)
        except Exception as e:
            return err(str(e) or "stt_failed", 502)
    else:
        transcript = text
    if not transcript:
        return err("no_speech", 422)

    triage = prism_triage(transcript, lang, mood, context)
    try:
        reply = assistant_reply(transcript, lang, history, context, triage, trusted_name)
    except Exception as e:
        return err(str(e) or "assistant_failed", 502)
    audio_name = speak_reply(reply, lang)

    db.execute(
        "INSERT INTO assistant_usage (device_id, day, count) VALUES (?, ?, 1) "
        "ON CONFLICT(device_id, day) DO UPDATE SET count = count + 1",
        (device_id, day),
    )
    db.commit()

    base = PUBLIC_URL or request.host_url.rstrip("/")
    return jsonify(
        {
            "ok": True,
            "transcript": transcript,
            "reply": reply,
            "audioUrl": f"{base}/api/assistant/audio/{audio_name}" if audio_name else None,
            "triage": triage,
        }
    )


@app.get("/api/assistant/audio/<name>")
def assistant_audio(name):
    if not re.match(r"^[a-f0-9]{32}\.mp3$", name):
        return err("not_found", 404)
    path = os.path.join(ASSISTANT_AUDIO_DIR, name)
    if not os.path.isfile(path):
        return err("not_found", 404)
    with open(path, "rb") as f:
        data = f.read()
    response = app.response_class(data, mimetype="audio/mpeg")
    response.headers["Cache-Control"] = "private, max-age=600"
    return response


# ---------------------------------------------------------------------------
# Landing page (the link shared on WhatsApp)
# ---------------------------------------------------------------------------

JOIN_PAGE = """<!doctype html>
<html lang="mr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wari Walk - Dindi</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
         background: #ffffff; color: #1F2A24; display: flex; min-height: 100vh;
         align-items: center; justify-content: center; padding: 24px; }
  main { max-width: 420px; width: 100%; text-align: center; }
  .flag { font-size: 56px; line-height: 1; margin-bottom: 12px; }
  h1 { color: #1E5B43; font-size: 30px; margin: 0 0 20px; }
  .lead { font-size: 22px; font-weight: 700; margin: 0 0 6px; line-height: 1.4; }
  .sub { font-size: 16px; color: #4a5a50; margin: 0 0 28px; }
  .btn { display: block; background: #1E5B43; color: #ffffff; text-decoration: none;
         font-size: 20px; font-weight: 700; padding: 18px 20px; border-radius: 40px;
         border: 3px solid #1F2A24; }
  .btn:active { transform: scale(0.98); }
  .note { font-size: 14px; color: #6b7a70; margin-top: 22px; line-height: 1.6; }
</style>
</head>
<body>
<main>
  <div class="flag">&#128681;</div>
  <h1>वारी वॉक</h1>
  {% if referrer %}
    <p class="lead">{{ referrer }} तुम्हाला आपल्या दिंडीत जोडत आहेत.</p>
    <p class="sub">{{ referrer }} invited you to their dindi on Wari Walk.</p>
    <a class="btn" href="wariwalk://join/{{ code }}">वारी वॉक उघडा &middot; Open Wari Walk</a>
    <p class="note">अ‍ॅप नसेल तर आधी वारी वॉक इन्स्टॉल करा, मग ही लिंक पुन्हा उघडा.<br>
    No app yet? Install Wari Walk first, then open this link again.</p>
  {% else %}
    <p class="lead">ही लिंक सापडली नाही.</p>
    <p class="sub">This invite link was not found.</p>
  {% endif %}
</main>
</body>
</html>
"""


@app.get("/join/<code>")
def join_page(code):
    code = code.strip().upper()
    row = get_db().execute(
        "SELECT name FROM users WHERE invite_code = ?", (code,)
    ).fetchone()
    referrer = escape(row["name"]) if row else None
    return render_template_string(JOIN_PAGE, referrer=referrer, code=escape(code))


# Optional: Android App Links verification file (see README.md).
@app.get("/.well-known/assetlinks.json")
def assetlinks():
    path = os.path.join(BASE_DIR, "assetlinks.json")
    if not os.path.isfile(path):
        return err("not_found", 404)
    with open(path, "r", encoding="utf-8") as f:
        return app.response_class(f.read(), mimetype="application/json")


init_db()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5000")))
