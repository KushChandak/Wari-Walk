"""Build stories_manifest.json from the app's stories.js and Marathi audio files.

Usage:
    python make_manifest.py [path-to-wari-walk-folder]

The manifest maps each story id (e.g. "01_alandi/1_chaar_bhavande") to its
Marathi audio duration in minutes, used for the dubbing budget.
"""

import json
import pathlib
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
APP_DIR = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "wari-walk"
STORIES_JS = APP_DIR / "stories.js"
AUDIO_DIR = APP_DIR / "assets" / "audio"
OUT = HERE / "stories_manifest.json"


def duration_seconds(path):
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    )
    return float(out.strip())


def main():
    src = STORIES_JS.read_text("utf-8")
    ids = re.findall(r'id:\s*"([^"]+)"', src)
    manifest = {}
    total = 0.0
    for story_id in ids:
        audio = AUDIO_DIR / (story_id + ".mp3")
        if not audio.is_file():
            sys.exit(f"Missing audio: {audio}")
        seconds = duration_seconds(audio)
        total += seconds
        manifest[story_id] = {"seconds": round(seconds, 1), "minutes": round(seconds / 60, 2)}
    OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), "utf-8")
    print(f"Wrote {OUT} with {len(manifest)} stories, {total / 60:.1f} minutes total")


if __name__ == "__main__":
    main()
