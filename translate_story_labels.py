"""Translate the 42 story labels into the 10 other UI languages with Sarvam Mayura.

Reads the Marathi + English labels from stories.js, translates the Marathi label
into each language (Indic-to-Indic), caches results in .translation_cache.json,
and writes story_labels.js.

Usage:
    python translate_story_labels.py --dry-run
    python translate_story_labels.py
    python translate_story_labels.py --force
"""

import argparse
import json
import pathlib
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent
STORIES_JS = ROOT / "stories.js"
OUT_FILE = ROOT / "story_labels.js"
CACHE_FILE = ROOT / ".translation_cache.json"
API_URL = "https://api.sarvam.ai/translate"
MODEL = "mayura:v1"
SLEEP = 1.05

LANGUAGES = [
    ("mr", "mr-IN"),
    ("hi", "hi-IN"),
    ("bn", "bn-IN"),
    ("gu", "gu-IN"),
    ("kn", "kn-IN"),
    ("ml", "ml-IN"),
    ("od", "od-IN"),
    ("pa", "pa-IN"),
    ("ta", "ta-IN"),
    ("te", "te-IN"),
    ("en", "en-IN"),
]

# Manual fixes after reviewing Mayura's output: (lang, Marathi label) -> text
LABEL_OVERRIDES = {
    ("hi", "ज्ञानेश्वरी आणि भिंत"): "ज्ञानेश्वरी और दीवार",
    ("bn", "ज्ञानेश्वरी आणि भिंत"): "জ্ঞানেশ্বরী ও দেয়াল",
    ("bn", "वारीची गोष्ट"): "ওয়ারির গল্প",
    ("bn", "संताची गोष्ट"): "সন্তের গল্প",
    ("bn", "संताची गोष्ट १"): "সন্তের গল্প ১",
    ("bn", "ही जागा १"): "এই স্থান ১",
    ("gu", "ज्ञानेश्वरी आणि भिंत"): "જ્ઞાનેશ્વરી અને દીવાલ",
    ("gu", "वारीची गोष्ट"): "વારીની વાર્તા",
    ("gu", "संताची गोष्ट"): "સંતની વાર્તા",
    ("gu", "संताची गोष्ट १"): "સંતની વાર્તા ૧",
    ("gu", "ही जागा"): "આ સ્થળ",
    ("gu", "ही जागा १"): "આ સ્થળ ૧",
    ("kn", "ज्ञानेश्वरी आणि भिंत"): "ಜ್ಞಾನೇಶ್ವರಿ ಮತ್ತು ಗೋಡೆ",
    ("kn", "वारीची गोष्ट"): "ವಾರಿಯ ಕಥೆ",
    ("kn", "संताची गोष्ट १"): "ಸಂತರ ಕಥೆ ೧",
    ("kn", "ही जागा १"): "ಈ ಸ್ಥಳ ೧",
    ("ml", "ज्ञानेश्वरी आणि भिंत"): "ജ്ഞാനേശ്വരിയും ചുമരും",
    ("ml", "वारीची गोष्ट"): "വാരിയുടെ കഥ",
    ("ml", "संताची गोष्ट"): "സന്തന്റെ കഥ",
    ("ml", "संताची गोष्ट १"): "സന്തന്റെ കഥ ൧",
    ("ml", "समाधी आणि पालखी"): "സമാധിയും പാല്ഖിയും",
    ("ml", "ही जागा १"): "ഈ സ്ഥലം ൧",
    ("od", "ज्ञानेश्वरी आणि भिंत"): "ଜ୍ଞାନେଶ୍ୱରୀ ଓ କାନ୍ଥ",
    ("od", "वारीची गोष्ट"): "ୱାରୀର କାହାଣୀ",
    ("od", "संताची गोष्ट"): "ସନ୍ଥଙ୍କ କାହାଣୀ",
    ("od", "संताची गोष्ट १"): "ସନ୍ଥଙ୍କ କାହାଣୀ ୧",
    ("pa", "ज्ञानेश्वरी आणि भिंत"): "ਗਿਆਨੇਸ਼ਵਰੀ ਅਤੇ ਕੰਧ",
    ("pa", "ही जागा"): "ਇਹ ਥਾਂ",
    ("pa", "ही जागा १"): "ਇਹ ਥਾਂ ੧",
    ("ta", "ज्ञानेश्वरी आणि भिंत"): "ஞானேஸ்வரி மற்றும் சுவர்",
    ("ta", "वारीची गोष्ट"): "வாரியின் கதை",
    ("ta", "संताची गोष्ट"): "சந்தரின் கதை",
    ("ta", "संताची गोष्ट १"): "சந்தரின் கதை ௧",
    ("ta", "समाधी आणि पालखी"): "சமாதி மற்றும் பால்கி",
    ("ta", "ही जागा १"): "இந்த இடம் ௧",
    ("te", "ज्ञानेश्वरी आणि भिंत"): "జ్ఞానేశ్వరి మరియు గోడ",
    ("te", "संताची गोष्ट १"): "సాధువుల కథ ౧",
    ("te", "ही जागा १"): "ఈ ప్రదేశం ౧",
}


def load_api_key():
    key = ""
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text("utf-8-sig").splitlines():
            line = line.strip()
            if line.startswith("SARVAM_API_KEY="):
                key = line.split("=", 1)[1].strip().strip('"').strip("'")
                break
    if not key:
        sys.exit("SARVAM_API_KEY not found in .env")
    return key


def load_cache():
    if CACHE_FILE.exists():
        try:
            return json.loads(CACHE_FILE.read_text("utf-8"))
        except (OSError, ValueError):
            return {}
    return {}


def save_cache(cache):
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=1), "utf-8")


class RateLimiter:
    def __init__(self, interval):
        self.interval = interval
        self.lock = threading.Lock()
        self.next_time = 0.0

    def wait(self):
        with self.lock:
            now = time.monotonic()
            wait = max(0.0, self.next_time - now)
            self.next_time = max(now, self.next_time) + self.interval
        if wait > 0:
            time.sleep(wait)


def call_mayura(api_key, text, target_code):
    body = {
        "input": text,
        "source_language_code": "mr-IN",
        "target_language_code": target_code,
        "model": MODEL,
        "mode": "formal",
        "speaker_gender": "Female",
        "output_script": "fully-native",
        "numerals_format": "native",
    }
    req = urllib.request.Request(
        API_URL,
        data=json.dumps(body).encode("utf-8"),
        headers={"api-subscription-key": api_key, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))["translated_text"].strip()


def translate_label(api_key, text, target_code):
    for attempt in range(4):
        try:
            out = call_mayura(api_key, text, target_code)
            if out:
                return out
        except urllib.error.HTTPError as e:
            if e.code == 402:
                sys.exit("Out of Sarvam credits (402).")
            if e.code not in (429, 500, 502, 503, 504):
                break
            time.sleep(10 * (attempt + 1))
            continue
        except Exception:
            pass
        time.sleep(2)
    print(f"    WARNING label {text!r} -> {target_code}: using Marathi", flush=True)
    return text


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    src = STORIES_JS.read_text("utf-8")
    pairs = re.findall(r'id:\s*"([^"]+)",\s*\n\s*label:\s*\["([^"]+)",\s*"([^"]+)"\]', src)
    if not pairs:
        sys.exit("No stories found in stories.js")

    cache = {} if args.force else load_cache()
    unique_mr = sorted({mr for _, mr, _ in pairs})
    pending = []
    for code, mayura in LANGUAGES:
        if code in ("mr", "en"):
            continue
        for mr in unique_mr:
            ck = f"label|{code}|{mr}"
            if ck not in cache:
                pending.append((code, mayura, mr, ck))

    print(f"{len(pairs)} stories, {len(unique_mr)} unique labels, {len(pending)} API calls needed.", flush=True)
    if args.dry_run:
        return

    if pending:
        api_key = load_api_key()
        limiter = RateLimiter(SLEEP)
        lock = threading.Lock()

        def work(item):
            i, (code, mayura, mr, ck) = item
            limiter.wait()
            out = translate_label(api_key, mr, mayura)
            with lock:
                cache[ck] = out
                save_cache(cache)
            print(f"[{i}/{len(pending)}] {code} {mr} -> {out}", flush=True)

        with ThreadPoolExecutor(max_workers=10) as pool:
            list(pool.map(work, enumerate(pending, 1)))

    lines = [
        "// Generated by translate_story_labels.py using Sarvam AI Mayura (mayura:v1).",
        "// Do not edit by hand: change stories.js or the script and run it again.",
        "",
        "export const STORY_LABELS = {",
    ]
    for story_id, mr, en in pairs:
        lines.append(f"  {json.dumps(story_id, ensure_ascii=False)}: {{")
        for code, _ in LANGUAGES:
            if code == "mr":
                value = mr
            elif code == "en":
                value = en
            else:
                value = LABEL_OVERRIDES.get((code, mr)) or cache.get(f"label|{code}|{mr}", mr)
            lines.append(f"    {code}: {json.dumps(value, ensure_ascii=False)},")
        lines.append("  },")
    lines.append("};")
    lines.append("")
    OUT_FILE.write_text("\n".join(lines), "utf-8")
    print(f"Wrote {OUT_FILE}", flush=True)


if __name__ == "__main__":
    main()
