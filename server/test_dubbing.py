"""Unit tests for the dubbing blueprint (no real Sarvam calls).

Run from the repo root:

    python server/test_dubbing.py
"""

from __future__ import annotations

import json
import os
import pathlib
import shutil
import sys
import tempfile
import unittest

from flask import Flask

SERVER_DIR = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))

import dubbing  # noqa: E402


class FakeSarvam:
    def __init__(self):
        self.live_calls = 0
        self.created = 0
        self.started = 0
        self.uploads = 0

    def request(self, method, path, api_key, json_body=None, timeout=60):
        if method == "POST" and path == "/dubbing/jobs":
            self.created += 1
            return {
                "status": "success",
                "data": {
                    "job_id": f"job{self.created}",
                    "upload_url": "https://upload.example/put",
                },
            }
        if method == "POST" and path.endswith("/start"):
            self.started += 1
            return {"status": "success", "data": {"status": "processing"}}
        if method == "GET" and path.endswith("/live-status"):
            self.live_calls += 1
            if self.live_calls == 1:
                return {"status": "success", "data": {"status": "in_progress", "progress": 50}}
            return {
                "status": "success",
                "data": {
                    "status": "completed",
                    "progress": 100,
                    "export": {"target_language": "hi-IN", "duration": 30},
                },
            }
        if method == "GET" and "/export-status" in path:
            return {
                "status": "success",
                "data": {
                    "exports": [
                        {
                            "target_language": "hi-IN",
                            "export_type": "audio",
                            "status": "completed",
                            "is_stale": False,
                            "download_url": "https://download.example/audio.wav",
                        },
                        {
                            "target_language": "hi-IN",
                            "export_type": "srt",
                            "status": "completed",
                            "is_stale": False,
                            "download_url": "https://download.example/sub.srt",
                        },
                    ]
                },
            }
        raise AssertionError(f"Unexpected Sarvam call: {method} {path}")

    def upload(self, upload_url, audio_bytes, content_type="audio/mpeg"):
        self.uploads += 1
        return 201


class DubbingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp(prefix="wari-dub-test-"))
        self._old = {
            "BASE_DIR": dubbing.BASE_DIR,
            "STORIES_MANIFEST": dubbing.STORIES_MANIFEST,
            "DUBBED_DIR": dubbing.DUBBED_DIR,
            "DB_PATH": dubbing.DB_PATH,
            "SARVAM_API_KEY": os.environ.get("SARVAM_API_KEY"),
            "DUB_BUDGET_MINUTES": os.environ.get("DUB_BUDGET_MINUTES"),
        }
        dubbing.BASE_DIR = self.tmp
        dubbing.STORIES_MANIFEST = self.tmp / "stories_manifest.json"
        dubbing.DUBBED_DIR = self.tmp / "dubbed"
        dubbing.DB_PATH = self.tmp / "dubbing.db"

        audio = self.tmp / "audio" / "mr" / "test_story" / "1_test.mp3"
        audio.parent.mkdir(parents=True)
        audio.write_bytes(b"fake-mp3" * 1000)
        dubbing.STORIES_MANIFEST.write_text(
            json.dumps(
                {
                    "stories": {
                        "test_story/1_test": {"audio": "audio/mr/test_story/1_test.mp3"}
                    }
                }
            ),
            "utf-8",
        )
        os.environ["SARVAM_API_KEY"] = "test-key"
        os.environ["DUB_BUDGET_MINUTES"] = "20"
        dubbing.init_db()

        self.fake = FakeSarvam()
        self._orig_request = dubbing._sarvam_request
        self._orig_upload = dubbing._upload_media
        self._orig_download = dubbing._download_bytes
        self._orig_convert = dubbing._convert_wav_to_mp3
        dubbing._sarvam_request = self.fake.request
        dubbing._upload_media = self.fake.upload
        dubbing._download_bytes = self._fake_download
        dubbing._convert_wav_to_mp3 = lambda wav: b"ID3fake-mp3"

        app = Flask(__name__)
        app.register_blueprint(dubbing.dubbing_bp)
        app.config["TESTING"] = True
        self.client = app.test_client()

    def tearDown(self):
        dubbing._sarvam_request = self._orig_request
        dubbing._upload_media = self._orig_upload
        dubbing._download_bytes = self._orig_download
        dubbing._convert_wav_to_mp3 = self._orig_convert
        for key in ("BASE_DIR", "STORIES_MANIFEST", "DUBBED_DIR", "DB_PATH"):
            setattr(dubbing, key, self._old[key])
        for key in ("SARVAM_API_KEY", "DUB_BUDGET_MINUTES"):
            if self._old[key] is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = self._old[key]
        shutil.rmtree(self.tmp, ignore_errors=True)

    @staticmethod
    def _fake_download(url, timeout=180):
        if url.endswith("audio.wav"):
            return b"RIFFfake-wav"
        if url.endswith("sub.srt"):
            return (
                "1\n00:00:00,000 --> 00:00:02,000\nनमस्ते\n\n"
                "2\n00:00:02,000 --> 00:00:04,000\nहर हर महादेव\n"
            ).encode("utf-8")
        raise AssertionError(f"Unexpected download URL: {url}")

    def test_full_dubbing_flow_and_cache(self):
        res = self.client.post("/api/stories/dub", json={"storyId": "test_story/1_test", "lang": "hi"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json()["status"], "processing")
        self.assertEqual(self.fake.created, 1)
        self.assertEqual(self.fake.uploads, 1)
        self.assertEqual(self.fake.started, 1)

        res = self.client.get("/api/stories/dub?storyId=test_story/1_test&lang=hi")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json()["status"], "processing")
        self.assertEqual(res.get_json()["progress"], 50)

        res = self.client.get("/api/stories/dub?storyId=test_story/1_test&lang=hi")
        self.assertEqual(res.status_code, 200)
        body = res.get_json()
        self.assertEqual(body["status"], "done")
        self.assertIn("/api/stories/audio/test_story/1_test/hi", body["url"])
        self.assertIn("नमस्ते", body["text"])
        self.assertIn("हर हर महादेव", body["text"])

        # Cached files exist and are served.
        mp3 = self.tmp / "dubbed" / "test_story" / "1_test" / "hi.mp3"
        self.assertTrue(mp3.exists())
        self.assertEqual(mp3.read_bytes(), b"ID3fake-mp3")
        audio_res = self.client.get("/api/stories/audio/test_story/1_test/hi")
        self.assertEqual(audio_res.status_code, 200)
        self.assertEqual(audio_res.data, b"ID3fake-mp3")

        # Second POST is served from cache without a new Sarvam job.
        res = self.client.post("/api/stories/dub", json={"storyId": "test_story/1_test", "lang": "hi"})
        self.assertEqual(res.get_json()["status"], "done")
        self.assertEqual(self.fake.created, 1)

        # Budget recorded 30 seconds = 0.5 minutes.
        conn = dubbing._db()
        used = conn.execute("SELECT minutes_used FROM budget WHERE id=1").fetchone()["minutes_used"]
        conn.close()
        self.assertAlmostEqual(used, 0.5, places=3)

    def test_budget_exceeded(self):
        os.environ["DUB_BUDGET_MINUTES"] = "0"
        res = self.client.post("/api/stories/dub", json={"storyId": "test_story/1_test", "lang": "hi"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json()["error"], "budget_exceeded")
        self.assertEqual(self.fake.created, 0)

    def test_missing_story(self):
        res = self.client.post("/api/stories/dub", json={"storyId": "nope/1", "lang": "hi"})
        self.assertEqual(res.status_code, 404)
        self.assertEqual(res.get_json()["error"], "story_not_found")

    def test_missing_api_key(self):
        os.environ["SARVAM_API_KEY"] = ""
        res = self.client.post("/api/stories/dub", json={"storyId": "test_story/1_test", "lang": "hi"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json()["error"], "dubbing_not_configured")

    def test_srt_to_text(self):
        text = dubbing._srt_to_text(
            b"1\n00:00:00,000 --> 00:00:02,000\n<i>Hello</i>\n\n2\n00:00:02,000 --> 00:00:04,000\nWorld\n"
        )
        self.assertEqual(text, "Hello\nWorld")


if __name__ == "__main__":
    unittest.main(verbosity=2)
