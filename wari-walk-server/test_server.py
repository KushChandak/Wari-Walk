"""Tests for the Dindi server. Run with:  python test_server.py"""

import io
import json
import os
import shutil
import struct
import tempfile
import unittest
import wave
from unittest import mock

_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp.close()
os.environ["WARI_DB"] = _tmp.name

import app as server  # noqa: E402  (must be imported after WARI_DB is set)


def make_wav(seconds=0.3, rate=22050):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(struct.pack("<" + "h" * int(seconds * rate), *([0] * int(seconds * rate))))
    return buf.getvalue()


class DindiServerTest(unittest.TestCase):
    def setUp(self):
        self.client = server.app.test_client()
        db = server.sqlite3.connect(server.DB_PATH)
        db.executescript(
            "DELETE FROM users; DELETE FROM edges; DELETE FROM cheers; DELETE FROM story_dubs; DELETE FROM assistant_usage;"
        )
        db.commit()
        db.close()
        self.out_dir = tempfile.mkdtemp(prefix="wari-dubs-")
        self._old_out = server.DUB_OUT_DIR
        server.DUB_OUT_DIR = self.out_dir
        self.audio_dir = tempfile.mkdtemp(prefix="wari-assistant-")
        self._old_audio = server.ASSISTANT_AUDIO_DIR
        server.ASSISTANT_AUDIO_DIR = self.audio_dir

    def tearDown(self):
        server.DUB_OUT_DIR = self._old_out
        server.ASSISTANT_AUDIO_DIR = self._old_audio
        shutil.rmtree(self.out_dir, ignore_errors=True)
        shutil.rmtree(self.audio_dir, ignore_errors=True)

    def post(self, path, body):
        return self.client.post(path, json=body)

    def link(self, a_id="device-aaaa-1111", a_name="Sneha", a_km=82, b_id="device-bbbb-2222", b_name="Amol", b_km=68):
        code = self.post("/api/dindi/invite", {"deviceId": a_id, "name": a_name, "km": a_km}).get_json()["code"]
        self.post("/api/dindi/join", {"code": code, "deviceId": b_id, "name": b_name, "km": b_km})

    def send_cheer(self, from_id, to_id, data=b"x" * 200, mime="audio/mp4"):
        return self.client.post(
            "/api/dindi/cheer",
            data={"fromId": from_id, "toId": to_id, "audio": (io.BytesIO(data), "cheer.m4a", mime)},
            content_type="multipart/form-data",
        )

    def test_health(self):
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json()["ok"], True)

    def test_sync_creates_user_and_returns_invite_link(self):
        res = self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "name": "Aaji", "km": 12.5})
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["ok"])
        self.assertEqual(data["me"]["name"], "Aaji")
        self.assertEqual(data["me"]["km"], 12.5)
        self.assertEqual(len(data["inviteCode"]), 8)
        self.assertTrue(data["inviteLink"].endswith("/join/" + data["inviteCode"]))
        self.assertEqual([m["name"] for m in data["members"]], ["Aaji"])
        self.assertTrue(data["members"][0]["me"])

    def test_sync_requires_name_for_new_user(self):
        res = self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "km": 5})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.get_json()["error"], "name_required")

    def test_sync_updates_existing_user(self):
        self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "name": "Aaji", "km": 5})
        res = self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "name": "Aaji Tai", "km": 9})
        data = res.get_json()
        self.assertEqual(data["me"]["name"], "Aaji Tai")
        self.assertEqual(data["me"]["km"], 9)
        self.assertEqual(len(data["members"]), 1)

    def test_invite_lookup_and_mutual_join(self):
        a = self.post("/api/dindi/invite", {"deviceId": "device-aaaa-1111", "name": "Sneha", "km": 82}).get_json()
        code = a["code"]

        lookup = self.client.get("/api/dindi/invite/" + code.lower())
        self.assertEqual(lookup.status_code, 200)
        self.assertEqual(lookup.get_json()["referrerName"], "Sneha")

        joined = self.post(
            "/api/dindi/join",
            {"code": code, "deviceId": "device-bbbb-2222", "name": "Amol", "km": 68},
        ).get_json()
        self.assertTrue(joined["ok"])
        self.assertFalse(joined["already"])
        self.assertEqual(joined["referrer"]["name"], "Sneha")
        names = [m["name"] for m in joined["members"]]
        self.assertEqual(names, ["Amol", "Sneha"])  # self first, then by km

        # Sneha's dindi now also has Amol (two-way link)
        sneha = self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "km": 82}).get_json()
        self.assertEqual([m["name"] for m in sneha["members"]], ["Sneha", "Amol"])

    def test_join_twice_does_not_duplicate(self):
        code = self.post("/api/dindi/invite", {"deviceId": "device-aaaa-1111", "name": "Sneha", "km": 82}).get_json()["code"]
        body = {"code": code, "deviceId": "device-bbbb-2222", "name": "Amol", "km": 68}
        self.post("/api/dindi/join", body)
        again = self.post("/api/dindi/join", body).get_json()
        self.assertEqual(len(again["members"]), 2)

    def test_join_own_link(self):
        code = self.post("/api/dindi/invite", {"deviceId": "device-aaaa-1111", "name": "Sneha", "km": 82}).get_json()["code"]
        res = self.post("/api/dindi/join", {"code": code, "deviceId": "device-aaaa-1111", "name": "Sneha", "km": 82}).get_json()
        self.assertTrue(res["already"])
        self.assertEqual(len(res["members"]), 1)

    def test_join_unknown_code(self):
        res = self.post("/api/dindi/join", {"code": "ZZZZZZZZ", "deviceId": "device-bbbb-2222", "name": "Amol", "km": 1})
        self.assertEqual(res.status_code, 404)
        self.assertEqual(res.get_json()["error"], "not_found")

    def test_three_people_chain(self):
        a = self.post("/api/dindi/invite", {"deviceId": "device-aaaa-1111", "name": "A", "km": 10}).get_json()["code"]
        b = self.post("/api/dindi/invite", {"deviceId": "device-bbbb-2222", "name": "B", "km": 20}).get_json()["code"]
        self.post("/api/dindi/join", {"code": a, "deviceId": "device-bbbb-2222", "name": "B", "km": 20})
        self.post("/api/dindi/join", {"code": b, "deviceId": "device-cccc-3333", "name": "C", "km": 30})
        # A's dindi: A + B (not C). B's dindi: B + A + C. C's dindi: C + B.
        a_members = self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "km": 10}).get_json()["members"]
        b_members = self.post("/api/dindi/sync", {"deviceId": "device-bbbb-2222", "km": 20}).get_json()["members"]
        c_members = self.post("/api/dindi/sync", {"deviceId": "device-cccc-3333", "km": 30}).get_json()["members"]
        self.assertEqual(sorted(m["name"] for m in a_members), ["A", "B"])
        self.assertEqual(sorted(m["name"] for m in b_members), ["A", "B", "C"])
        self.assertEqual(sorted(m["name"] for m in c_members), ["B", "C"])

    def test_validation(self):
        self.assertEqual(self.post("/api/dindi/sync", {"deviceId": "x", "name": "A", "km": 1}).status_code, 400)
        self.assertEqual(self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "name": "   ", "km": 1}).status_code, 400)
        self.assertEqual(self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "name": "A", "km": -5}).status_code, 400)
        long_name = "x" * 41
        self.assertEqual(self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "name": long_name, "km": 1}).status_code, 400)

    def test_join_page(self):
        code = self.post("/api/dindi/invite", {"deviceId": "device-aaaa-1111", "name": "Sneha", "km": 82}).get_json()["code"]
        page = self.client.get("/join/" + code)
        self.assertEqual(page.status_code, 200)
        html = page.get_data(as_text=True)
        self.assertIn("Sneha", html)
        self.assertIn("wariwalk://join/" + code, html)
        missing = self.client.get("/join/NOPE1234")
        self.assertEqual(missing.status_code, 200)
        self.assertIn("सापडली नाही", missing.get_data(as_text=True))

    # --- voice cheers ---

    def test_cheer_requires_link(self):
        self.post("/api/dindi/sync", {"deviceId": "device-aaaa-1111", "name": "Sneha", "km": 82})
        self.post("/api/dindi/sync", {"deviceId": "device-bbbb-2222", "name": "Amol", "km": 68})
        res = self.send_cheer("device-aaaa-1111", "device-bbbb-2222")
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.get_json()["error"], "not_in_dindi")

    def test_cheer_flow(self):
        self.link()
        audio = b"FAKEAUDIO" * 30
        sent = self.send_cheer("device-bbbb-2222", "device-aaaa-1111", data=audio)
        self.assertEqual(sent.status_code, 200)
        cheer_id = sent.get_json()["id"]

        # Sneha received it from Amol
        sneha = self.client.get("/api/dindi/cheers?deviceId=device-aaaa-1111").get_json()
        self.assertEqual(len(sneha["received"]), 1)
        self.assertEqual(sneha["received"][0]["fromName"], "Amol")
        self.assertFalse(sneha["received"][0]["heard"])
        self.assertTrue(sneha["received"][0]["url"].endswith(f"/api/dindi/cheer/{cheer_id}/audio"))
        self.assertEqual(sneha["sent"], [])

        # Amol sees it in sent
        amol = self.client.get("/api/dindi/cheers?deviceId=device-bbbb-2222").get_json()
        self.assertEqual(len(amol["sent"]), 1)
        self.assertEqual(amol["sent"][0]["toName"], "Sneha")
        self.assertEqual(amol["received"], [])

        # Audio comes back with the right bytes and type
        audio_res = self.client.get(f"/api/dindi/cheer/{cheer_id}/audio")
        self.assertEqual(audio_res.status_code, 200)
        self.assertEqual(audio_res.data, audio)
        self.assertEqual(audio_res.mimetype, "audio/mp4")

        # Only the receiver can mark it heard
        wrong = self.post(f"/api/dindi/cheer/{cheer_id}/heard", {"deviceId": "device-bbbb-2222"})
        self.assertEqual(wrong.status_code, 403)
        ok = self.post(f"/api/dindi/cheer/{cheer_id}/heard", {"deviceId": "device-aaaa-1111"})
        self.assertEqual(ok.status_code, 200)
        sneha = self.client.get("/api/dindi/cheers?deviceId=device-aaaa-1111").get_json()
        self.assertTrue(sneha["received"][0]["heard"])

    def test_cheer_validation(self):
        self.link()
        self.assertEqual(self.send_cheer("device-aaaa-1111", "device-aaaa-1111").status_code, 400)
        self.assertEqual(self.send_cheer("device-aaaa-1111", "device-bbbb-2222", mime="text/plain").status_code, 400)
        self.assertEqual(self.send_cheer("device-aaaa-1111", "device-bbbb-2222", data=b"tiny").status_code, 400)
        self.assertEqual(self.send_cheer("device-aaaa-1111", "device-bbbb-2222", data=b"x" * (2 * 1024 * 1024 + 10)).status_code, 400)
        missing = self.client.post(
            "/api/dindi/cheer",
            data={"fromId": "device-aaaa-1111", "toId": "device-bbbb-2222"},
            content_type="multipart/form-data",
        )
        self.assertEqual(missing.status_code, 400)
        self.assertEqual(missing.get_json()["error"], "missing_audio")
        self.assertEqual(self.client.get("/api/dindi/cheer/999/audio").status_code, 404)
        self.assertEqual(self.post("/api/dindi/cheer/999/heard", {"deviceId": "device-aaaa-1111"}).status_code, 404)

    # --- on-demand story dubbing ---

    STORY = "01_alandi/1_chaar_bhavande"
    MANIFEST = {STORY: {"seconds": 382.6, "minutes": 6.38}}

    def test_parse_srt(self):
        srt = "1\n00:00:00,059 --> 00:00:01,829\nराम कृष्ण हरी।\n\n2\n00:00:02,043 --> 00:00:05,965\nपहिली ओळ\nदुसरी ओळ\n"
        self.assertEqual(server.parse_srt(srt), "राम कृष्ण हरी। पहिली ओळ दुसरी ओळ")

    def test_story_dub_not_configured(self):
        with mock.patch.object(server, "SARVAM_API_KEY", ""):
            res = self.post("/api/stories/dub", {"storyId": self.STORY, "lang": "hi"})
        self.assertEqual(res.status_code, 503)
        self.assertEqual(res.get_json()["error"], "dubbing_not_configured")

    def test_story_dub_validation(self):
        with mock.patch.object(server, "SARVAM_API_KEY", "test-key"), mock.patch.object(
            server, "load_manifest", return_value=self.MANIFEST
        ):
            self.assertEqual(self.post("/api/stories/dub", {"storyId": "nope", "lang": "hi"}).status_code, 404)
            self.assertEqual(self.post("/api/stories/dub", {"storyId": self.STORY, "lang": "mr"}).status_code, 400)
            self.assertEqual(self.post("/api/stories/dub", {"storyId": self.STORY, "lang": "xx"}).status_code, 400)
        self.assertEqual(self.client.get("/api/stories/dub?storyId=" + self.STORY + "&lang=hi").get_json()["status"], "none")
        self.assertEqual(self.client.get("/api/stories/audio/" + self.STORY + "/hi").status_code, 404)

    def test_story_dub_flow(self):
        wav = make_wav()
        srt = "1\n00:00:00,000 --> 00:00:01,000\nनमस्ते दुनिया\n".encode("utf-8")

        def fake_http(method, url, body=None, headers=None, raw=None, timeout=120):
            if url.endswith("/live-status"):
                return 200, {"data": {"status": "completed", "progress": 100}}
            if "/export-status" in url:
                return 200, {
                    "data": {
                        "exports": [
                            {"export_type": "audio", "status": "completed", "download_url": "https://x/audio.wav"},
                            {"export_type": "srt", "status": "completed", "download_url": "https://x/subs.srt"},
                        ]
                    }
                }
            if url == "https://x/audio.wav":
                return 200, wav
            if url == "https://x/subs.srt":
                return 200, srt
            return 404, {"error": "unexpected"}

        with mock.patch.object(server, "SARVAM_API_KEY", "test-key"), mock.patch.object(
            server, "load_manifest", return_value=self.MANIFEST
        ), mock.patch.object(server, "create_dub_job", return_value="job-123") as create, mock.patch.object(
            server, "http_request", side_effect=fake_http
        ):
            res = self.post("/api/stories/dub", {"storyId": self.STORY, "lang": "hi"})
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.get_json()["status"], "processing")
            create.assert_called_once_with(self.STORY, "hi")

            # Second request while processing does not create another job
            self.post("/api/stories/dub", {"storyId": self.STORY, "lang": "hi"})
            self.assertEqual(create.call_count, 1)

            # Polling finishes the job, converts WAV -> MP3 and stores the SRT text
            status = self.client.get("/api/stories/dub?storyId=" + self.STORY + "&lang=hi").get_json()
            self.assertEqual(status["status"], "done")
            self.assertEqual(status["text"], "नमस्ते दुनिया")
            self.assertTrue(status["url"].endswith("/api/stories/audio/" + self.STORY + "/hi"))

            audio = self.client.get("/api/stories/audio/" + self.STORY + "/hi")
            self.assertEqual(audio.status_code, 200)
            self.assertEqual(audio.mimetype, "audio/mpeg")
            self.assertGreater(len(audio.data), 100)

            # Cached: asking again returns done without creating a job
            again = self.post("/api/stories/dub", {"storyId": self.STORY, "lang": "hi"}).get_json()
            self.assertEqual(again["status"], "done")
            self.assertEqual(create.call_count, 1)

    def test_story_dub_failure(self):
        def fake_http(method, url, body=None, headers=None, raw=None, timeout=120):
            return 200, {"data": {"status": "failed", "progress": 10, "error_message": "bad audio"}}

        with mock.patch.object(server, "SARVAM_API_KEY", "test-key"), mock.patch.object(
            server, "load_manifest", return_value=self.MANIFEST
        ), mock.patch.object(server, "create_dub_job", return_value="job-bad"), mock.patch.object(
            server, "http_request", side_effect=fake_http
        ):
            self.post("/api/stories/dub", {"storyId": self.STORY, "lang": "hi"})
            status = self.client.get("/api/stories/dub?storyId=" + self.STORY + "&lang=hi").get_json()
            self.assertEqual(status["status"], "failed")
            self.assertIn("bad audio", status["error"])

    def test_story_dub_budget(self):
        db = server.sqlite3.connect(server.DB_PATH)
        db.execute(
            "INSERT INTO story_dubs (story_id, lang, status, minutes, created_at, updated_at) VALUES (?, ?, 'done', ?, 1, 1)",
            ("01_alandi/2_dnyaneshwari_ani_bhint", "hi", 6.18),
        )
        db.commit()
        db.close()
        with mock.patch.object(server, "SARVAM_API_KEY", "test-key"), mock.patch.object(
            server, "load_manifest", return_value=self.MANIFEST
        ), mock.patch.object(server, "DUB_BUDGET_MINUTES", 10.0), mock.patch.object(
            server, "create_dub_job", return_value="job-1"
        ) as create:
            res = self.post("/api/stories/dub", {"storyId": self.STORY, "lang": "hi"})
        self.assertEqual(res.status_code, 429)
        self.assertEqual(res.get_json()["error"], "budget_exceeded")
        create.assert_not_called()

    # --- voice assistant ---

    DEVICE = "device-aaaa-1111"

    def fake_sarvam(self, urgent=0.02, call_family=0.03, category="fitness", reply="चालत राहा, छान चालले आहे!", tts=True):
        import base64

        def fake_http(method, url, body=None, headers=None, raw=None, timeout=120):
            if url.endswith("/speech-to-text"):
                return 200, {"transcript": "मी आज किती चालले?"}
            if url.endswith("/v2/systemone"):
                return 200, {
                    "answers": {
                        "urgent": {"type": "noul", "noul": urgent},
                        "category": {"type": "choice", "choice": category, "probabilities": {category: 0.8}},
                        "severity": {"type": "score", "score": 0.5},
                        "call_family": {"type": "noul", "noul": call_family},
                    }
                }
            if url.endswith("/v2/chat/completions"):
                return 200, {"choices": [{"message": {"role": "assistant", "content": reply}}]}
            if url.endswith("/text-to-speech"):
                if not tts:
                    return 500, {"error": "tts down"}
                return 200, {"audios": [base64.b64encode(b"ID3fake-mp3-bytes" * 20).decode()]}
            return 404, {"error": "unexpected " + url}

        return fake_http

    def ask(self, body, audio=None):
        if audio is not None:
            data = {k: (v if isinstance(v, str) else json.dumps(v)) for k, v in body.items()}
            data["audio"] = (io.BytesIO(audio), "voice.m4a", "audio/mp4")
            return self.client.post("/api/assistant/ask", data=data, content_type="multipart/form-data")
        return self.post("/api/assistant/ask", body)

    def test_assistant_not_configured(self):
        with mock.patch.object(server, "SARVAM_API_KEY", ""):
            res = self.ask({"deviceId": self.DEVICE, "lang": "mr", "text": "नमस्कार"})
        self.assertEqual(res.status_code, 503)
        self.assertEqual(res.get_json()["error"], "assistant_not_configured")

    def test_assistant_validation(self):
        with mock.patch.object(server, "SARVAM_API_KEY", "test-key"):
            self.assertEqual(self.ask({"deviceId": "x", "lang": "mr", "text": "hi"}).status_code, 400)
            self.assertEqual(self.ask({"deviceId": self.DEVICE, "lang": "xx", "text": "hi"}).status_code, 400)
            self.assertEqual(self.ask({"deviceId": self.DEVICE, "lang": "mr"}).get_json()["error"], "missing_input")
            self.assertEqual(self.ask({"deviceId": self.DEVICE, "lang": "mr"}, audio=b"tiny").status_code, 400)
        self.assertEqual(self.client.get("/api/assistant/audio/nope.mp3").status_code, 404)

    def test_assistant_text_flow_and_limit(self):
        with mock.patch.object(server, "SARVAM_API_KEY", "test-key"), mock.patch.object(
            server, "http_request", side_effect=self.fake_sarvam()
        ), mock.patch.object(server, "ASSISTANT_DAILY_LIMIT", 1):
            res = self.ask(
                {
                    "deviceId": self.DEVICE,
                    "lang": "mr",
                    "text": "मी आज किती चालले?",
                    "history": [{"role": "user", "content": "नमस्कार"}],
                    "context": {"km": 12, "stepsToday": 3400},
                    "trustedName": "Sneha",
                    "mood": "good",
                }
            )
            self.assertEqual(res.status_code, 200)
            data = res.get_json()
            self.assertEqual(data["transcript"], "मी आज किती चालले?")
            self.assertEqual(data["reply"], "चालत राहा, छान चालले आहे!")
            self.assertFalse(data["triage"]["callFamily"])
            self.assertTrue(data["audioUrl"].endswith(".mp3"))
            audio = self.client.get("/api/assistant/audio/" + data["audioUrl"].rsplit("/", 1)[1])
            self.assertEqual(audio.status_code, 200)
            self.assertEqual(audio.mimetype, "audio/mpeg")
            self.assertGreater(len(audio.data), 100)

            # Daily limit reached
            again = self.ask({"deviceId": self.DEVICE, "lang": "mr", "text": "पुन्हा"})
            self.assertEqual(again.status_code, 429)
            self.assertEqual(again.get_json()["error"], "assistant_limit")

    def test_assistant_audio_flow_and_safety_flag(self):
        with mock.patch.object(server, "SARVAM_API_KEY", "test-key"), mock.patch.object(
            server, "http_request", side_effect=self.fake_sarvam(urgent=0.8, call_family=0.7, category="emergency")
        ):
            res = self.ask({"deviceId": self.DEVICE, "lang": "mr", "trustedName": "Sneha"}, audio=b"x" * 500)
            self.assertEqual(res.status_code, 200)
            data = res.get_json()
            self.assertEqual(data["transcript"], "मी आज किती चालले?")
            self.assertTrue(data["triage"]["callFamily"])
            self.assertEqual(data["triage"]["category"], "emergency")

    def test_assistant_survives_prism_and_tts_failure(self):
        def fake_http(method, url, body=None, headers=None, raw=None, timeout=120):
            if url.endswith("/v2/systemone"):
                return 500, {"error": "prism down"}
            if url.endswith("/v2/chat/completions"):
                return 200, {"choices": [{"message": {"content": "ठीक आहे."}}]}
            return 500, {"error": "down"}

        with mock.patch.object(server, "SARVAM_API_KEY", "test-key"), mock.patch.object(
            server, "http_request", side_effect=fake_http
        ):
            res = self.ask({"deviceId": self.DEVICE, "lang": "hi", "text": "नमस्ते"})
            self.assertEqual(res.status_code, 200)
            data = res.get_json()
            self.assertEqual(data["reply"], "ठीक आहे.")
            self.assertIsNone(data["audioUrl"])
            self.assertFalse(data["triage"]["available"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
