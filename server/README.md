# Wari Walk server — story dubbing add-on

The app already calls these endpoints on the Dindi server:

- `POST /api/stories/dub` with `{ "storyId": "...", "lang": "hi" }`
- `GET /api/stories/dub?storyId=...&lang=...`
- `GET /api/stories/audio/<storyId>/<lang>`

`dubbing.py` is a drop-in Flask blueprint that implements them with the
**Sarvam Dubbing API** and caches the result per `(story, language)`.

## What to upload to PythonAnywhere

Copy these into the existing server folder (next to `app.py`):

1. `dubbing.py`
2. `stories_manifest.json` (already generated for all 72 stories: 42 Pandharpur + 30 Kedarnath)
3. `audio/mr/` — run `python server/prepare_audio.py` to copy the app's
   `assets/audio/` contents here, so you have
   `audio/mr/01_alandi/1_chaar_bhavande.mp3`, `audio/mr/k01_haridwar/1_ganga.mp3`, etc.
4. `requirements.txt`

Then in the existing `app.py`, add:

```python
from dubbing import dubbing_bp
app.register_blueprint(dubbing_bp)
```

If your `app.py` already defines `/api/stories/dub` or
`/api/stories/audio/...` routes, remove those old route functions first so
Flask does not register the same endpoint twice.

Install the new dependency and reload:

```bash
pip install --user -r requirements.txt
```

In the PythonAnywhere WSGI file, add:

```python
os.environ["SARVAM_API_KEY"] = "your-key-here"
os.environ["DUB_BUDGET_MINUTES"] = "20"
```

Make sure the PythonAnywhere allowlist includes `api.sarvam.ai` and
`*.amazonaws.com` (the upload/download URLs are signed AWS URLs).

Reload the web app. The blueprint creates `dubbing.db` and `dubbed/` next to
`app.py` automatically; the server folder must be writable.

## How it works

1. `POST /api/stories/dub` creates a Sarvam Dubbing job with
   `src_lang=mr-IN`, `target_langs=[<lang>-IN]`, `export_options=["audio","srt"]`,
   `voice_cloning=true`, `register="classic-colloquial"`.
2. It uploads `audio/mr/<storyId>.mp3` to the signed `upload_url`, then starts
   the job.
3. `GET /api/stories/dub` polls `live-status` and, once the job is complete,
   reads `export-status`, downloads the WAV + SRT, converts the WAV to a
   48 kbps mono MP3 with `lameenc`, and stores:
   - `dubbed/<storyId>/<lang>.mp3`
   - `dubbed/<storyId>/<lang>.txt`
   - `dubbed/<storyId>/<lang>.srt`
4. `GET /api/stories/audio/<storyId>/<lang>` serves the cached MP3.
5. The budget cap (`DUB_BUDGET_MINUTES`, default 20) is tracked in `dubbing.db`
   and returns `budget_exceeded` when the limit is reached.

## Regenerating the manifest

If you add or remove stories:

```bash
python server/build_manifest.py
```

Then copy the new MP3s to `audio/mr/` and upload the updated
`stories_manifest.json`.

## Testing locally

```bash
python server/test_dubbing.py
```

The tests mock the Sarvam HTTP calls and the WAV→MP3 conversion, so they run
without a real API key or `lameenc`.
