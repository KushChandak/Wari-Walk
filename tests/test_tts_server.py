"""Tests for server/tts.py (chunking, cache key, API key handling) without Flask installed."""
import importlib.util
import os
import sys
import types

flask = types.ModuleType("flask")


class Blueprint:
    def __init__(self, *a, **k):
        pass

    def route(self, *a, **k):
        def deco(fn):
            return fn
        return deco


flask.Blueprint = Blueprint
flask.jsonify = lambda obj: obj
flask.request = None
flask.send_file = lambda *a, **k: None
sys.modules["flask"] = flask

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "tts.py")
spec = importlib.util.spec_from_file_location("tts", path)
tts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tts)

sentence = "यमुना नदी सूर्य की बेटी है और यम की बहन है। यह गढ़वाल हिमालय से निकलकर मैदानों तक बहती है। "
text = " ".join(f"({i}) " + sentence * 3 for i in range(12))
assert len(text) > 2500, len(text)
chunks = tts.split_text(text)
assert len(chunks) >= 2, len(chunks)
assert all(len(c) <= 1800 for c in chunks), [len(c) for c in chunks]
assert " ".join(chunks).split() == text.split(), "chunks must contain the whole text"
assert tts.split_text("") == []
assert tts.split_text("short text") == ["short text"]
assert tts.cache_key("abc", "hi") == tts.cache_key("abc", "hi")
assert tts.cache_key("abc", "hi") != tts.cache_key("abc", "en")
assert tts.cache_key("abc", "hi") != tts.cache_key("abd", "hi")
os.environ["SARVAM_API_KEY"] = "your_key_here"
assert tts.api_key() == ""
os.environ["SARVAM_API_KEY"] = "test-key"
assert tts.api_key() == "test-key"
assert tts.LANG_CODES["od"] == "od-IN" and tts.LANG_CODES["hi"] == "hi-IN" and len(tts.LANG_CODES) == 11
print("TTS SERVER TESTS PASSED", len(chunks), "chunks")
