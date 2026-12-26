"""Minimal local Flask app for testing the dubbing blueprint.

    python server/example_app.py

Then set SARVAM_API_KEY in the environment and call:

    curl -X POST http://127.0.0.1:5000/api/stories/dub \
      -H "Content-Type: application/json" \
      -d '{"storyId":"k01_haridwar/1_ganga","lang":"hi"}'
"""

from flask import Flask

from dubbing import dubbing_bp

app = Flask(__name__)
app.register_blueprint(dubbing_bp)


if __name__ == "__main__":
    app.run(debug=True)
