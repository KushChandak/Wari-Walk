# Wari Walk — Dindi server

A small Flask + SQLite server for the shared **dindi** (family and friends group) in Wari Walk.

- Each app install has a random device id.
- Each user has one permanent 8-character invite code.
- A user's dindi = the user + everyone they have invited or been invited by.
- Inviting is **two-way**: when B opens A's link, B joins A's dindi **and** A joins B's dindi.
- Members can send each other short **voice cheers** (recorded in the app, stored as audio blobs in SQLite).
- Stories can be **dubbed on demand** into the user's language with the **Sarvam Dubbing API** (speech-to-speech, keeps the narrator's voice). Each story/language is dubbed once and cached on the server.
- A **voice assistant** answers questions by voice: **Saaras v4** (speech to text) → **Sarvam Prism** (safety check) → **Sarvam 105B** (the answer) → **Bulbul v4 Flash** (spoken reply).
- Only `name`, `km`, voice cheers, dubbed story files and a daily assistant counter are stored. No step data, no accounts, no passwords. Voice questions are not saved.

## Files

| File | What it is |
|---|---|
| `app.py` | The whole server (API + landing page + SQLite setup + story dubbing) |
| `requirements.txt` | `Flask`, `lameenc` (WAV → MP3 for dubbed stories) |
| `test_server.py` | Tests: `python test_server.py` |
| `make_manifest.py` | Builds `stories_manifest.json` from the app's `stories.js` + audio |
| `stories_manifest.json` | Story id → Marathi audio duration (for the dubbing budget) |
| `audio/mr/` | The 42 Marathi story MP3s (source for dubbing) |
| `dubbed/` | Dubbed MP3s created on demand (not in git) |
| `assistant_audio/` | Spoken assistant replies, deleted after 15 minutes (not in git) |
| `dindi.db` | Created automatically on first run (not in git) |

## Run locally

```powershell
pip install -r requirements.txt
python app.py
```

Then open `http://127.0.0.1:5000/` — it should say `{"ok": true, "service": "wari-walk-dindi"}`.

## API

All API responses are JSON with `ok: true` or `ok: false, error: "..."`.

| Method | Path | Body / notes |
|---|---|---|
| `GET` | `/` | Health check |
| `POST` | `/api/dindi/sync` | `{ deviceId, name?, km }` → `{ me, inviteCode, inviteLink, members }` |
| `POST` | `/api/dindi/invite` | `{ deviceId, name, km }` → `{ code, link, members }` |
| `GET` | `/api/dindi/invite/<code>` | → `{ referrerName }` (404 if unknown) |
| `POST` | `/api/dindi/join` | `{ code, deviceId, name, km }` → `{ referrer, me, members }` |
| `POST` | `/api/dindi/cheer` | multipart: `fromId`, `toId`, `audio` (file, max 2 MB) → `{ id }` |
| `GET` | `/api/dindi/cheers?deviceId=...` | → `{ received: [...], sent: [...] }` |
| `GET` | `/api/dindi/cheer/<id>/audio` | The audio file of a cheer |
| `POST` | `/api/dindi/cheer/<id>/heard` | `{ deviceId }` → marks a received cheer as heard |
| `POST` | `/api/stories/dub` | `{ storyId, lang }` → starts a Sarvam dubbing job (or returns the cached result) |
| `GET` | `/api/stories/dub?storyId=...&lang=...` | → `{ status: "processing" \| "done" \| "failed", progress, url, text }` |
| `GET` | `/api/stories/audio/<storyId>/<lang>` | The dubbed MP3 (or WAV) |
| `POST` | `/api/assistant/ask` | multipart (`deviceId`, `lang`, `audio` file or `text`, optional `history`, `context`, `trustedName`, `mood`) → `{ transcript, reply, audioUrl, triage }` |
| `GET` | `/api/assistant/audio/<name>` | The spoken reply (temporary MP3) |
| `GET` | `/join/<code>` | HTML landing page with an "Open Wari Walk" button (`wariwalk://join/<code>`) |

`members` is always: yourself first (`me: true`), then the others by km (highest first).
A cheer can only be sent between two people who are linked in the same dindi. Cheers older than 30 days are deleted automatically.

### Story dubbing

- `lang` is the app language code: `hi`, `bn`, `gu`, `kn`, `ml`, `od`, `pa`, `ta`, `te`, `en` (Odia maps to Sarvam's `or-IN` for Dubbing).
- The server calls Sarvam Dubbing (`POST /dubbing/jobs`, uploads `audio/mr/<storyId>.mp3`, starts the job), polls `live-status` and `export-status` when the app asks, downloads the dubbed audio + SRT, converts the WAV to a 48 kbps mono MP3 with `lameenc`, and stores it in `dubbed/<storyId>/<lang>.mp3`. The SRT becomes the translated story text.
- **Budget:** `DUB_BUDGET_MINUTES` (default 20) caps the total source minutes that can be dubbed. Dubbing costs ₹40 per source minute per language, so 20 minutes ≈ ₹800. Failed jobs are not counted.
- **Key:** `SARVAM_API_KEY` must be set in the environment (see below). It is never sent to the app.

### Voice assistant

- `lang` is the app language code (`mr`, `hi`, `bn`, `gu`, `kn`, `ml`, `od`, `pa`, `ta`, `te`, `en`).
- **Saaras v4** (`POST /speech-to-text`, `mode: "transcribe"`) turns the voice clip (max 4 MB, about 25 s) into text. The clip is not stored.
- **Sarvam Prism** (`POST /v2/systemone`, `model: "sarvam-prism"`) answers four typed questions about the text: `urgent` (yes/no), `category` (emergency / distress / health / fitness / smalltalk / other), `severity` (0–4) and `call_family` (yes/no). If `urgent`, `call_family` or `emergency` reaches `0.35`, the reply tells her to call her trusted person and the app shows a call card. If Prism fails, the assistant still answers (the call card is always available in the app).
- **Sarvam 105B** (`POST /v2/chat/completions`, `model: "sarvam-105b-conversations"`) writes a short, warm reply in her language. The system prompt forbids diagnosis and medicines and includes her walk numbers (km, steps today, next stop, day).
- **Bulbul v4 Flash** (`POST /text-to-speech`, `output_audio_codec: "mp3"`) speaks the reply. The MP3 is saved in `assistant_audio/` and deleted after 15 minutes.
- **Limit:** `ASSISTANT_DAILY_LIMIT` (default 100) turns per device per day (UTC). `ASSISTANT_MODEL` can override the chat model.
- **Key:** same `SARVAM_API_KEY` as dubbing.

## Deploy on PythonAnywhere (free)

1. Make a free account at <https://www.pythonanywhere.com>.
2. Upload `app.py` and `requirements.txt` into a folder, e.g. `/home/YOURUSERNAME/wari-walk-server`
   (Files tab → upload, or `git clone` if you push this folder to GitHub).
3. Open a **Bash console** and install the requirements:
   ```bash
   pip install --user -r ~/wari-walk-server/requirements.txt
   ```
4. **Web** tab → **Add a new web app** → **Manual configuration** → **Python 3.x** → **Next** → **Done**.
5. In the **Code** section, click the **WSGI configuration file** link and replace its contents with:
   ```python
   import os
   import sys

   os.environ["SARVAM_API_KEY"] = "your-sarvam-key-here"
   os.environ["DUB_BUDGET_MINUTES"] = "20"  # optional: cap on dubbed minutes

   path = "/home/YOURUSERNAME/wari-walk-server"
   if path not in sys.path:
       sys.path.insert(0, path)

   from app import app as application
   ```
   (replace `YOURUSERNAME` with your PythonAnywhere username and put your real Sarvam key).
6. For story dubbing, upload `stories_manifest.json` and the Marathi audio:
   - upload `audio_mr.zip` to `/home/YOURUSERNAME/wari-walk-server/`, then in Bash:
     ```bash
     cd ~/wari-walk-server && unzip -o audio_mr.zip
     ```
   - this creates `audio/mr/<storyId>.mp3` (42 files, ~35 MB).
7. Click **Reload YOURUSERNAME.pythonanywhere.com**.
8. Open `https://YOURUSERNAME.pythonanywhere.com/` — you should see `{"ok": true, "service": "wari-walk-dindi"}`.

`dindi.db` is created automatically next to `app.py` on the first request. Do not delete it — it holds all users, dindi links, voice cheers and dub status.

**Updating an existing deployment:** upload the new `app.py`, `requirements.txt`, `stories_manifest.json` and `audio_mr.zip` (overwrite), run `pip install --user -r requirements.txt` and `unzip -o audio_mr.zip` in Bash, add the `os.environ` lines to the WSGI file, then click **Reload**. New tables are created automatically on reload; existing users and links stay.

**Note:** PythonAnywhere free accounts can only call allowlisted sites. `api.sarvam.ai` and the S3 upload/download hosts (`*.amazonaws.com`) are on the allowlist, so dubbing works from the free server.

## Optional: open the app directly from the link (Android App Links)

Right now the WhatsApp link opens the landing page, and the button opens the app with `wariwalk://join/<code>`.
To make Android open the app straight from `https://YOURUSERNAME.pythonanywhere.com/join/<code>`:

1. Get the SHA-256 fingerprint of the keystore used to sign the APK:
   ```powershell
   keytool -list -v -keystore android\app\debug.keystore -alias androiddebugkey -storepass android -keypass android
   ```
   (for a release APK, use your release keystore instead).
2. Create `assetlinks.json` in this folder:
   ```json
   [
     {
       "relation": ["delegate_permission/common.handle_all_urls"],
       "target": {
         "namespace": "android_app",
         "package_name": "com.anonymous.wariwalk",
         "sha256_cert_fingerprints": ["AA:BB:..."]
       }
     }
   ]
   ```
3. Add an auto-verified intent filter for the PythonAnywhere host in `android/app/src/main/AndroidManifest.xml`
   (and in `app.json` under `android.intentFilters` so prebuild keeps it).
4. Reload the web app and reinstall the APK.
