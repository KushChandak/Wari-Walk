# Wari Walk — feature update (all brief features inside the Expo app)

All work is inside the existing Wari Walk app (Expo SDK 59 / React Native). The old
Dindi web app was removed; nothing outside Wari Walk remains.

## What was added

- **Registration (first launch)** — `RegisterScreen.js`: name (with push-to-talk mic), gender
  (female = existing `assets/wari/walker.png` unchanged; male = new SVG avatar `MaleAvatar.js`,
  same 171×420 box, no flag, arms hanging down, same bob/sway), language dropdown (11 languages,
  native script, instant text change). Name/gender editable later in Profile and Settings.
- **Profile** — `ProfileScreen.js`: opened from the "You" box; name + avatar, total steps ever,
  total distance, yatras completed (count + list), edit name/gender.
- **Yatra flow + locking** — `YatraScreens.js`, `appState.js`: Yatra list → details → big
  "Start Yatra" (confirm) → active yatra; other yatras show 🔒 + "End your current yatra to
  start another" and a disabled Start button; active one marked "In progress". One "End Yatra"
  button with confirm ("End this yatra? Your steps and distance will be saved."); completed only
  if the finish was reached, otherwise saved as "ended early"; active cleared; all unlocked.
  State persists in AsyncStorage `wari-walk/app`; legacy `wari-walk/setup` + per-yatra step keys
  are migrated; corrupted data is backed up. Edge cases handled: start twice, 0-step end,
  finish while active (chime + banner + End offered), reload mid-yatra.
- **Back buttons** — shared `BackBar` (same position/style) on yatra list, yatra details,
  profile, settings and the story sheet; Android hardware back and browser Back (history
  pushState/popstate) follow the same stack. Home has no Back button.
- **Data-driven SVG map** — `MapView.js` + `mapData*.js` + `mapGeometry.js` + `mapEnv.js` for
  Pandharpur, Kedarnath and Char Dham: terrain, layered snow-capped mountains, rivers with
  shore/ripples/reflection tint, paths, bridges, arches, temples, huts, rocks, 3 tree variants
  with sway, grass/flowers, wind streaks + leaves, weather, time-of-day light, walker avatar.
  One fixed segment, no tiles/mirror/repeat (the old flipped map copies are gone); camera
  clamped to `[-140, H − viewH + 140]` with calm sky/ground fade past the ends.
- **Validator** — `mapValidator.js`: arches, bridges, overlaps, water/path/mountain rules,
  waypoint coverage. 0 violations on all 3 maps.
- **Day/night** — real local time, smooth blend; night 20–05, dawn 05–09, day 09–17,
  evening 17–20; sun/moon, stars, light tint, water tint, shadows; updates every 30 s.
- **Char Dham** — third yatra: Haridwar → Rishikesh → Barkot → Janki Chatti → Yamunotri →
  Uttarkashi → Gangotri → Harsil → Guptkashi → Sonprayag → Gaurikund → Kedarnath → Joshimath →
  Badrinath → Mana; real km scaled ×0.2 (1096 → 219.2 km); seasons (summer/monsoon/autumn/
  winter) from the real date with Settings toggle + manual override; winter-seat note.
- **Stories** — `data/stories/*.json` (intro, 9 waypoint stories, Yamunotri 6, Gangotri 6,
  Kedarnath 7, Badrinath 7 = 36 Char Dham chapters, ~1550–2030 words per dham, English + Hindi
  fully written; titles for the other 9 languages in `data/storyTitles.js`, text falls back to
  English). Tradition vs recorded history marked; sources in `server/` notes and chapter
  `sourceNotes`. Existing Pandharpur/Kedarnath stories and dubbing still work.
- **Audio** — `tts.js`: Sarvam TTS via proxy `/api/tts` (chunked playback) with silent fallback
  to `expo-speech` (browser speechSynthesis on web); Listen/Pause/Resume/Stop + progress on
  Char Dham chapters; auto-read setting. `server/tts.py` Flask blueprint: chunking ≤1800 chars,
  disk cache by hash, single-worker queue, retry/backoff on 429/5xx, `/api/stt` (saaras:v4).
  `chime.js`: soft completion chime (Web Audio on web, tiny `assets/wari/chime.wav` on native),
  respects master × sfx volume, skipped at 0. `MicButton.js`: push-to-talk STT (30 s cap,
  mic-denied message).
- **Settings** — `SettingsScreen.js`: master/voice/sfx volume steppers, follow time of day,
  follow real season + manual picker, reduce motion (wind/water/tree sway), wind, text size
  (small/normal/large/xl), language selector (instant), auto-read, edit name/gender, reset
  progress with double confirmation. All persisted.

## Tests (`tests/`, run `node tests/run-all.mjs` after `npx expo export --platform web --output-dir dist`)

| Script | Result |
|---|---|
| `map-validator.mjs` (3 maps) | PASS — 0 violations |
| `map-end.test.mjs` (3 maps, 12 checks each) | PASS |
| `e2e.test.mjs` (3 yatras × 18 checks + locking/end-early/reload/edge/corrupt/migration) | PASS |
| `back.test.mjs` (17 checks) | PASS |
| `time.test.mjs` (03:00, 07:00, 13:00, 18:30, 22:00; 47 checks) | PASS |
| `season.test.mjs` (May/Aug/Oct/Jan; 63 checks) | PASS |
| `registration.test.mjs` (11 languages, avatars; 44 checks) | PASS |
| `settings.test.mjs` (18 checks) | PASS |
| `tts.test.mjs` (chunking/cache key + speechSynthesis fallback; 6 checks) | PASS |

All Playwright tests assert zero console errors/warnings.

## Needs attention

- New native modules were added (`react-native-svg`, `expo-speech`): rebuild the development
  build / APK (`npx expo run:android` or EAS) before installing on the phone.
- Upload `server/tts.py` to the PythonAnywhere server (register the blueprint in `app.py`) to
  use Sarvam TTS/STT; until then Char Dham stories use the device voice (expo-speech) and the
  mic button shows "voice input is not available".
- Text size scaling is applied to the map card, tabs, story text and recap; the new list/settings
  screens use large fixed sizes.
- The old `SetupScreen.js` is no longer used (kept in the repo).
