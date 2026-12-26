"""Build stories_manifest.json from the app's bundled Marathi story audio.

Run from anywhere:

    python server/build_manifest.py

It scans ``assets/audio/**/*.mp3`` in the app repo and writes
``server/stories_manifest.json`` with one entry per story:

    {
      "stories": {
        "01_alandi/1_chaar_bhavande": {
          "audio": "audio/mr/01_alandi/1_chaar_bhavande.mp3",
          "yatra": "pandharpur"
        },
        "k01_haridwar/1_ganga": {
          "audio": "audio/mr/k01_haridwar/1_ganga.mp3",
          "yatra": "kedarnath"
        }
      }
    }

The server expects the MP3s to be copied to ``server/audio/mr/`` with the same
relative paths.
"""

from __future__ import annotations

import json
import pathlib

SERVER_DIR = pathlib.Path(__file__).resolve().parent
REPO_ROOT = SERVER_DIR.parent
AUDIO_DIR = REPO_ROOT / "assets" / "audio"
OUT_FILE = SERVER_DIR / "stories_manifest.json"


def main() -> None:
    if not AUDIO_DIR.exists():
        raise SystemExit(f"Audio folder not found: {AUDIO_DIR}")

    stories = {}
    for mp3 in sorted(AUDIO_DIR.rglob("*.mp3")):
        rel = mp3.relative_to(AUDIO_DIR).with_suffix("")
        story_id = rel.as_posix()
        yatra = "kedarnath" if story_id.startswith("k") else "pandharpur"
        stories[story_id] = {
            "audio": f"audio/mr/{story_id}.mp3",
            "yatra": yatra,
        }

    OUT_FILE.write_text(
        json.dumps({"stories": stories}, ensure_ascii=False, indent=2) + "\n",
        "utf-8",
    )
    print(f"Wrote {OUT_FILE} with {len(stories)} stories")


if __name__ == "__main__":
    main()
