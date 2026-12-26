"""Copy the app's bundled Marathi story MP3s into server/audio/mr/.

Run from anywhere:

    python server/prepare_audio.py

The server's dubbing blueprint expects:

    server/audio/mr/<storyId>.mp3

This script copies every ``assets/audio/**/*.mp3`` from the app repo into
``server/audio/mr/`` with the same relative paths.
"""

from __future__ import annotations

import pathlib
import shutil

SERVER_DIR = pathlib.Path(__file__).resolve().parent
REPO_ROOT = SERVER_DIR.parent
SRC = REPO_ROOT / "assets" / "audio"
DST = SERVER_DIR / "audio" / "mr"


def main() -> None:
    if not SRC.exists():
        raise SystemExit(f"Audio folder not found: {SRC}")
    count = 0
    for mp3 in sorted(SRC.rglob("*.mp3")):
        rel = mp3.relative_to(SRC)
        target = DST / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(mp3, target)
        count += 1
    print(f"Copied {count} MP3s to {DST}")


if __name__ == "__main__":
    main()
