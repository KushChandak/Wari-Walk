"""Generate Marathi story audio with Sarvam AI Bulbul TTS (bulbul:v4-flash).

Put your key in a file named .env next to this script:
    SARVAM_API_KEY=your_key_here

Commands:
    python generate_audio.py --dry-run     # show what would be generated (no API calls)
    python generate_audio.py --samples     # make 4 voice samples in audio_samples/
    python generate_audio.py               # generate all stories into assets/audio/
    python generate_audio.py --voice mukul_mr_stories
    python generate_audio.py --force       # regenerate files that already exist

The script reads stories/<stop>/<story>.txt and writes assets/audio/<stop>/<story>.mp3.
Existing MP3s are skipped so you never pay for the same story twice.
Stories longer than 2,500 characters are split at paragraph breaks, generated in
pieces, and joined into one MP3 with ffmpeg.
"""

import argparse
import base64
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
STORIES_DIR = ROOT / "stories"
OUT_DIR = ROOT / "assets" / "audio"
SAMPLES_DIR = ROOT / "audio_samples"
CACHE_DIR = ROOT / ".audio_cache"  # per-chunk MP3 cache so a failed join never pays twice

API_URL = "https://api.sarvam.ai/text-to-speech"
MODEL = "bulbul:v4-flash"
LANGUAGE = "mr-IN"
DEFAULT_VOICE = "rupali_mr_stories"
PACE = 0.85
MAX_CHARS = 2500
PRICE_PER_1000_CHARS = 2.0  # bulbul:v4-flash, in rupees

SAMPLE_VOICES = [
    "rupali_mr_stories",
    "mukul_mr_stories",
    "mrunal_mr_narration",
    "neha_mr_narration",
]
SAMPLE_TEXT = (
    "राम कृष्ण हरी! मी तुमची वारीची सोबती. आज आपण आळंदीपासून पंढरपूरकडे निघालो आहोत. "
    "प्रत्येक थांब्यावर एक गोष्ट तुमची वाट पाहत आहे. चला, हळूहळू चालत जाऊया."
)


def load_api_key():
    """Read SARVAM_API_KEY from the environment, or from .env next to this script."""
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if key:
        return key
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text("utf-8-sig").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            name, value = line.split("=", 1)
            if name.strip() == "SARVAM_API_KEY":
                key = value.strip().strip('"').strip("'")
                break
    if not key:
        sys.exit(
            "SARVAM_API_KEY not found.\n"
            f"Open {ROOT / '.env'} and put your key after SARVAM_API_KEY= "
            "(no spaces, no quotes needed)."
        )
    return key


def split_text(text, limit=MAX_CHARS):
    """Split text into chunks of at most `limit` characters, preferring paragraph breaks."""
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if len(text) <= limit:
        return [text]

    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    chunks = []
    current = ""
    for para in paragraphs:
        if len(para) > limit:
            # Very long paragraph: fall back to sentence breaks, then hard cuts.
            if current:
                chunks.append(current)
                current = ""
            sentences = para.replace("।", "।\n").replace("?", "?\n").replace("!", "!\n").split("\n")
            for sentence in sentences:
                sentence = sentence.strip()
                if not sentence:
                    continue
                if len(sentence) > limit:
                    if current:
                        chunks.append(current)
                        current = ""
                    for i in range(0, len(sentence), limit):
                        chunks.append(sentence[i : i + limit])
                elif len(current) + len(sentence) + 1 <= limit:
                    current = (current + " " + sentence).strip()
                else:
                    chunks.append(current)
                    current = sentence
            continue

        candidate = (current + "\n\n" + para).strip() if current else para
        if len(candidate) <= limit:
            current = candidate
        else:
            chunks.append(current)
            current = para
    if current:
        chunks.append(current)
    return chunks


def tts_request(text, voice, api_key, retries=4):
    """Call Sarvam TTS and return the MP3 bytes."""
    body = {
        "model": MODEL,
        "language_code": LANGUAGE,
        "speaker": voice,
        "text": text,
        "pace": PACE,
        "enable_preprocessing": True,
        "output_audio_codec": "mp3",
    }
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    headers = {
        "api-subscription-key": api_key,
        "Content-Type": "application/json",
    }

    for attempt in range(1, retries + 1):
        req = urllib.request.Request(API_URL, data=data, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=300) as resp:
                payload = json.load(resp)
            audios = payload.get("audios") or []
            if not audios:
                raise RuntimeError(f"Sarvam returned no audio: {payload}")
            return b"".join(base64.b64decode(a) for a in audios)
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", "replace")
            if err.code in (429, 500, 502, 503, 504) and attempt < retries:
                wait = 2 ** attempt
                print(f"    HTTP {err.code}, retrying in {wait}s...")
                time.sleep(wait)
                continue
            raise RuntimeError(f"Sarvam HTTP {err.code}: {detail}") from err
        except urllib.error.URLError as err:
            if attempt < retries:
                wait = 2 ** attempt
                print(f"    network error ({err.reason}), retrying in {wait}s...")
                time.sleep(wait)
                continue
            raise

    raise RuntimeError("Sarvam request failed after retries")


def join_mp3s(parts, out_path):
    """Join MP3 files into one using ffmpeg's concat demuxer."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg not found on PATH; needed to join long stories")
    with tempfile.TemporaryDirectory() as tmp:
        list_file = pathlib.Path(tmp) / "list.txt"
        lines = []
        for part in parts:
            escaped = str(part).replace("'", "'\\''")
            lines.append(f"file '{escaped}'")
        list_file.write_text("\n".join(lines), "utf-8")
        cmd = [
            ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
            "-f", "concat", "-safe", "0", "-i", str(list_file),
            "-c", "copy", str(out_path),
        ]
        subprocess.run(cmd, check=True)


def generate_story(txt_path, out_path, voice, api_key, dry_run=False, force=False):
    """Generate one story MP3. Returns 'skip', 'dry', 'ok'."""
    text = txt_path.read_text("utf-8-sig")
    chunks = split_text(text)
    rel = txt_path.relative_to(STORIES_DIR)

    if out_path.exists() and not force:
        print(f"skip  {rel} (already exists)")
        return "skip"
    if dry_run:
        print(f"would {rel}: {len(text)} chars, {len(chunks)} request(s) -> {out_path.relative_to(ROOT)}")
        return "dry"

    out_path.parent.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        parts = []
        for i, chunk in enumerate(chunks, 1):
            cache_key = hashlib.sha1(f"{MODEL}|{voice}|{PACE}|{chunk}".encode("utf-8")).hexdigest()
            cached = CACHE_DIR / f"{cache_key}.mp3"
            if cached.exists():
                print(f"  {rel} part {i}/{len(chunks)} (cached)", flush=True)
            else:
                print(f"  {rel} part {i}/{len(chunks)} ({len(chunk)} chars)...", flush=True)
                cached.write_bytes(tts_request(chunk, voice, api_key))
                time.sleep(0.4)  # stay well under the 150 requests/minute limit
            part = pathlib.Path(tmp) / f"part_{i}.mp3"
            shutil.copyfile(cached, part)
            parts.append(part)
        # ffmpeg picks the output format from the extension, so the temp name must end in .mp3
        tmp_out = out_path.with_suffix(".tmp.mp3")
        if len(parts) == 1:
            shutil.copyfile(parts[0], tmp_out)
        else:
            join_mp3s(parts, tmp_out)
        tmp_out.replace(out_path)
    print(f"ok    {rel} -> {out_path.relative_to(ROOT)} ({out_path.stat().st_size // 1024} KB)")
    return "ok"


def make_samples(api_key, force=False):
    SAMPLES_DIR.mkdir(parents=True, exist_ok=True)
    for voice in SAMPLE_VOICES:
        out_path = SAMPLES_DIR / f"{voice}.mp3"
        if out_path.exists() and not force:
            print(f"skip  {out_path.name} (already exists)")
            continue
        print(f"sample {voice}...", flush=True)
        out_path.write_bytes(tts_request(SAMPLE_TEXT, voice, api_key))
        print(f"ok    {out_path.relative_to(ROOT)}")
        time.sleep(0.4)


def main():
    parser = argparse.ArgumentParser(description="Generate Marathi story audio with Sarvam TTS")
    parser.add_argument("--voice", default=DEFAULT_VOICE, help=f"bulbul:v4-flash speaker (default: {DEFAULT_VOICE})")
    parser.add_argument("--samples", action="store_true", help="generate 4 short voice samples to compare")
    parser.add_argument("--dry-run", action="store_true", help="show the plan and cost without calling the API")
    parser.add_argument("--force", action="store_true", help="regenerate files that already exist")
    args = parser.parse_args()

    story_files = sorted(STORIES_DIR.glob("*/*.txt"))
    if not story_files:
        sys.exit(f"No story .txt files found in {STORIES_DIR}")

    if args.dry_run:
        total_chars = 0
        total_requests = 0
        for txt_path in story_files:
            text = txt_path.read_text("utf-8-sig")
            chunks = split_text(text)
            total_chars += len(text)
            total_requests += len(chunks)
            out_path = OUT_DIR / txt_path.relative_to(STORIES_DIR).with_suffix(".mp3")
            generate_story(txt_path, out_path, args.voice, "", dry_run=True)
        cost = total_chars / 1000 * PRICE_PER_1000_CHARS
        print(
            f"\n{len(story_files)} stories, {total_requests} requests, "
            f"{total_chars} chars, about Rs {cost:.2f} at {MODEL} ({args.voice})"
        )
        return

    api_key = load_api_key()

    if args.samples:
        make_samples(api_key, force=args.force)
        return

    counts = {"ok": 0, "skip": 0, "failed": 0}
    for txt_path in story_files:
        out_path = OUT_DIR / txt_path.relative_to(STORIES_DIR).with_suffix(".mp3")
        try:
            result = generate_story(txt_path, out_path, args.voice, api_key, force=args.force)
            counts[result] += 1
        except Exception as err:  # keep going so one bad story doesn't stop the batch
            counts["failed"] += 1
            print(f"FAIL  {txt_path.relative_to(STORIES_DIR)}: {err}", file=sys.stderr)

    print(f"\ndone: {counts['ok']} generated, {counts['skip']} skipped, {counts['failed']} failed")
    if counts["failed"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
