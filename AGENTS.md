# Wari Walk: handoff for a new chat

Written 25 December 2026, as app work begins.

## Me and how to help

- Kush, Class 10 student in Mumbai. Know Python and some JavaScript; this is my first app.
- Explain with physical analogies and first principles.
- Be honest and criticise weak ideas. No yes-man answers.

## How I want to build and learn

I want AI to write the code while I learn how it works: how Expo and Expo Go work, the commands, the functions and the fundamentals. My target is the level I know Flask: I understand it, though I don't write much of it.

For each feature:

1. Explain the idea first, using Flask comparisons where they help.
2. Write one small piece of code.
3. Have me change one thing myself.
4. Have me explain back what each part does before moving on.

**Start with lesson 1:** run the button app, then add a second button that resets the minutes to 0. I try it before asking, then paste my code. This is only a practice exercise, not a feature of Wari Walk.

## Hackathon

- Sarvam AI Year-End Hackathon, online, 25–30 December.
- Needs at least one Sarvam product; mixing a few earns more points.
- Judges 90%, leaderboard 10%. Pick one main track when submitting.
- Final submission details were due on Discord before 30 December. Check what they accept (APK, video, GitHub).
- There is also a “Post More Online” track for the best build-journey post.
- Page: https://www.sarvam.ai/year-end-hackathon

## The idea

**Track: Hit the Gym** (“a fitness or health habit app”).

My grandmother walks every morning. Her walking moves her along a virtual Pandharpur Wari, from Alandi to Pandharpur. Each stop unlocks a story in her language, and there is a recap at the end.

- The app **counts her steps itself**. She does not say or type how far she walked.
- **Walk with Wari** already does a virtual Wari, so my angle is an app an elder never has to learn, plus family involvement.

## UI decisions

- Full-screen illustrated map with a floating top card.
- Bottom bar with three tabs: **वारी** (walk), **गोष्टी** (stories and stamps), **दिंडी** (family and friends).
- Marathi by default, with an English switch.
- Simple: walker, stamps and a days flag. No coins, XP or levels.
- White, deep green and a saffron accent; no added gradients.
- Dindi tab: combined distance, a card per family member, voice cheer, reply, invite.

## Mockup status

- The latest mockup from the previous chat is `wari-walk-final.html`, based on my own original mockup.
- I have since added the assets myself, so **my copy is the one to use**.
- AI-generated assets: grandmother walker (green saree, saffron flag), Alandi, Jejuri and Pandharpur temples, a village house, and banyan, mango and neem trees.
- It is HTML only. It does not drop into Expo; the screens must be rebuilt in React Native.
- Step counts, distances, family names and stories are sample data.

## Tech plan

- **JavaScript with Expo (React Native).** Android.
- `expo-sensors` (Pedometer), `expo-audio`, AsyncStorage.
- **Sarvam:** use Bulbul to generate story audio once with a Python script, then bundle the files in the app. Mayura can translate. No server needed for this version.
- Never put the API key inside the app.

### Step counting (biggest risk)

As checked on 24 December:

- The SDK 58 live counter does not deliver updates while the app is in the background.
- SDK 59 (beta) can fetch Android step history through a Google recording service, after the app has subscribed.
- Expo Go on Android cannot use the pedometer, so a **development build** is needed.
- I was told to create the project with `--template blank@sdk-58`, so it would need upgrading to SDK 59.
- Docs: https://docs.expo.dev/versions/v59.0.0/sdk/pedometer.md
- Fallback: count only while the app is open.
- She must carry her phone and allow activity permission.

## Dindi (shared group) — Flask server

- Server code lives in `D:\kush\projects\wari-walk-server\` (`app.py`, SQLite `dindi.db`, `test_server.py`, `README.md` with PythonAnywhere deploy steps). Hosted at `https://jeeduel.pythonanywhere.com`.
- App client: `dindi.js` (server URL constant `DINDI_SERVER`, device id + name in AsyncStorage key `wari-walk/dindi`, API calls, `parseJoinCode`). UI: `DindiScreen.js`.
- Flow: "Add people" → asks name once → `POST /api/dindi/invite` → `Share.share` with `https://<server>/join/<code>` (WhatsApp etc.). Link opens a landing page with an "Open Wari Walk" button (`wariwalk://join/<code>`). App parses the code (`Linking.getInitialURL` + `url` event), looks up the referrer, asks for a name, `POST /api/dindi/join` → two-way link: joiner is added to referrer's dindi and referrer to joiner's dindi.
- Voice cheers: each member card has "Hear cheer" (plays latest received cheer, marks heard when finished) and "Reply" (records up to 15 s with `expo-audio` recorder, uploads multipart to `POST /api/dindi/cheer`, stored as BLOB in SQLite, max 2 MB, deleted after 30 days). Cheers polled every 15 s while Dindi tab is open.
- Each user has a permanent 8-char invite code. A dindi = self + everyone linked to them. Only `name`, `km` and voice cheers are stored.
- `app.json` has `"scheme": "wariwalk"` and `expo-audio` with `recordAudioAndroid: true`; `android/app/src/main/AndroidManifest.xml` has the VIEW/BROWSABLE intent filter and `RECORD_AUDIO` permission (debug APK rebuilt with both).
- Tested: 14 server unit tests pass; full two-device invite/join/cheer flow on web (Playwright with fake mic); deep link on the real phone reached the server lookup.
- **Hosted server needs the updated `app.py` uploaded** (cheers endpoints were added after the first deploy) and the web app reloaded.

## Languages (UI) — Sarvam Mayura

- 11 UI languages: Marathi (default), Hindi, Bengali, Gujarati, Kannada, Malayalam, Odia, Punjabi, Tamil, Telugu, English.
- `translate_ui.py` generates `translations.js` using Sarvam AI Mayura (`mayura:v1`, formal mode, native script/numerals). English is the source; Marathi is hand-written; stop names are transliterated with Sarvam Transliteration (Marathi input, `auto` source). Cache in `.translation_cache.json` (gitignored); manual fixes in `OVERRIDES`. Commands: `python translate_ui.py --dry-run`, `python translate_ui.py` (only missing strings call the API), `--force`, `--lang hi`.
- `i18n.js`: `makeT(lang)` → `T(key, { name, link })`, `localizeDigits(lang, n)`, `LANGUAGES`, `languageInfo`. Placeholder tokens kept by Mayura: `#NAME#`, `$DINDI$`, `&APP&`, `@WARI@`, `~ALANDI~`, `^PANDHARPUR^`, `%LINK%`.
- Setup screen: language dropdown (all 11). Map screen: language button opens a vertical dropdown menu. Language saved in `wari-walk/setup` as `lang` code (`mr`, `hi`, …, `en`); old `mr`/`en` values still work.
- Stories (text, audio, labels) are still Marathi only; non-Marathi UI shows English story labels and a note. Story translations are a later task.

## Stories in other languages — on-demand Sarvam Dubbing

- Stories are **not** pre-translated. When the app language is not Marathi, tapping a story asks the server to dub it with the **Sarvam Dubbing API** (speech-to-speech, `voice_cloning: true` keeps Neha's voice, `register: "classic-colloquial"`, `export_options: ["audio", "srt"]`).
- Server (`wari-walk-server/app.py`): `POST /api/stories/dub {storyId, lang}` creates the job (uploads `audio/mr/<storyId>.mp3`), `GET /api/stories/dub` polls Sarvam and when done downloads the WAV + SRT, converts WAV → 48 kbps mono MP3 with `lameenc`, stores `dubbed/<storyId>/<lang>.mp3` and the SRT text; `GET /api/stories/audio/<storyId>/<lang>` serves it. Cached per (story, lang). Budget cap `DUB_BUDGET_MINUTES` (default 20 ≈ ₹800 at ₹40/min per language). Odia maps to `or-IN` for Dubbing.
- Server needs `SARVAM_API_KEY` in the PythonAnywhere WSGI file, `stories_manifest.json`, `audio/mr/` (from `audio_mr.zip`), and `pip install --user -r requirements.txt` (adds `lameenc`). PythonAnywhere allowlist includes `api.sarvam.ai` and `*.amazonaws.com`.
- App (`App.js`): for `lang !== "mr"`, `playStory`/`togglePlay` call `requestStoryDub` then poll `getStoryDub` every 4 s; shows "Dubbing the story…" state, plays the dubbed URL, shows the translated text from the SRT, falls back to bundled Marathi audio on failure/budget. `dindi.js` has `requestStoryDub`/`getStoryDub`.
- Story labels: `translate_story_labels.py` → `story_labels.js` (8 unique labels × 9 languages via Mayura, Indic-to-Indic from Marathi).
- Tested locally with real Sarvam Dubbing (Pune story 1 & 2 in Hindi, ~₹32): job completes in ~40–70 s, exports appear ~30 s later, MP3 ~220 KB for 37 s. Web Playwright test passed (processing → done → Hindi text + audio, no errors).
- **Not yet uploaded to PythonAnywhere** — needs the new `app.py`, `requirements.txt`, `stories_manifest.json`, `audio_mr.zip` (unzip to `audio/mr/`), WSGI env vars, reload.

## Kedarnath Yatra (added)

- Second pilgrimage selectable in Setup: **Kedarnath** (Haridwar → Rishikesh → Devprayag → Srinagar → Rudraprayag → Ukhimath → Guptkashi → Sonprayag → Gaurikund → Kedarnath, ~221 km).
- Data: `kedarnath_stops.js`, `kedarnath_stories.js` (10 stops × 3 Marathi stories = 30), `kedarnath_story_labels.js` (11 languages), `pilgrimages.js` (shared config for both yatras), `river_frames.js`.
- Audio: 30 MP3s in `assets/audio/k01_haridwar ... k10_kedarnath`, generated with Bulbul (`neha_mr_narration`). Text files in `stories/k01_haridwar ... k10_kedarnath`.
- Map: `assets/wari/kedarnath_map.jpg` (720×3000) with climate zones — tropical plains at the bottom, pine forest in the middle, snow/alpine and Kedarnath temple at the top. Stop icons `art_ked_*.png`, setup card `setup-kedarnath.png`.
- River animation: 8 looping wave frames per map (`river_waves_0..7.png` for Pandharpur, `kedarnath_river_0..7.png` for Kedarnath), cycled by `RiverWaves` in `App.js` every 160 ms.
- Progress is stored separately per yatra (`wari-walk/steps/kedarnath`, `wari-walk/heard/kedarnath`); Pandharpur keeps the old keys.
- About sheet (ⓘ) → **Change yatra** switches between Pandharpur and Kedarnath without losing the other's progress.
- Dubbing for Kedarnath uses the same `/api/stories/dub` flow; the server needs the Kedarnath audio + manifest entries to actually dub them (otherwise the app falls back to Marathi audio).
- Server dubbing add-on is in `server/`: `dubbing.py` (drop-in Flask blueprint), `stories_manifest.json` (all 72 stories), `build_manifest.py`, `prepare_audio.py`, `test_dubbing.py`, `README.md` with PythonAnywhere steps.
- When dubbing fails, the app now shows a clear fallback note and a **Play Marathi audio (dubbing unavailable)** button instead of just "Listen in Marathi".

## Recap and completion

- When `km` reaches the end, the final stop's story opens; closing it shows the recap panel: steps walked, distance, destination reached, days, stamps, plus **See stories**, **Open Dindi**, **Walk again** (reset with confirm), **Back to map**.
- A badge appears on the Dindi tab when the yatra completes; the Dindi screen shows a completion notice.
- The map footer shows a **🏁 Yatra complete!** button after completion to reopen the recap.
- Story sheet has an **All stories** button to jump back to the stories tab.

## Illustrated map + simplified yatra flow (27 Dec)

- The plain SVG map (`MapView.js`, `mapData*.js`, `mapYatras.js`) is **no longer used**; it stays in the repo unused. The map is now `IllustratedMap.js`: the old illustrated `assets/wari/map.jpg` (Pandharpur) and `assets/wari/kedarnath_map.jpg` (Kedarnath, snowy/hilly) with the stop art PNGs (`art_*.png`, `art_ked_*.png`), name + km labels, the walker (`walker.png` or `MaleAvatar` for male), auto-scroll follow, looping river wave frames (`river_frames.js`) and falling snow on Kedarnath. It takes `yatra` (from `PILGRIMAGES`), `km`, `lang`, `gender`, `reduceMotion`, `onStopPress`.
- The **yatra list page and yatra details page are removed** from the flow (`YatraScreens.js` is still used only for `BackBar`). After registration the app auto-starts **Pandharpur Wari** and opens the map directly.
- **Char Dham is hidden for now**: `PILGRIMAGE_IDS = ["pandharpur", "kedarnath"]` in `pilgrimages.js` (data stays in `PILGRIMAGES`; `appState.js` ignores saved active/history entries for hidden yatras).
- Switching yatras: the small chip in the map top card (`yatra-switch-btn`, e.g. "पंढरपूर वारी ▾") opens a small modal with Pandharpur Wari / Kedarnath Yatra (`yatra-option-*`); switching ends the current yatra and starts the other from 0 (confirm modal `switch-modal`, new keys `yatras.switchTitle/switchText/switchConfirm` in `i18n_extra.js` en/mr/hi).
- After **End yatra** (or reset) the walk tab shows a simple start card (`screen-start-yatra`, `start-yatra-pandharpur` / `start-yatra-kedarnath`) instead of the yatra list.
- Side decorations (`mapDecor.js`): the Pandharpur map sides are filled with village houses (over the six empty plots) and extra trees (`tree_banyan.png`, `tree_mango.png`, `tree_neem.png`, `house.png` — extracted from Kush's original art, transparent PNGs). No temples on the sides (Kush asked to remove them; temples stay only as stop art). `IllustratedMap.js` draws them on the main map and on the flipped copies above/below. `MAP_DECOR.kedarnath` is empty (its map is already full).
- `MaleAvatar.js`: leg/arm keys fixed (`"leg"+side`, `"arm"+side`) to stop duplicate-key errors; `MapView.js` `pressProps` helper uses `onClick` on web to avoid react-native-svg responder warnings (kept for when the SVG map is re-enabled).
- `expo-speech` and `react-native-svg` were in `package.json` but not installed — run `npm install` after pulling.

## Voice assistant — Sarvam Saaras + Prism + 105B + Bulbul

- Map screen has a **सहाय्यक** pill button (mini orb + label) above the language button. It opens `AssistantScreen.js` (full-screen modal), a **voice-first screen**: big animated orb (`AssistantOrb.js`) in the centre, status + one caption (last question + last reply + replay, **no chat list**), trusted-person row, and **four quick buttons at the bottom** (पावले / पाय दुखतात / थकले / मदत = SOS; short labels `assistant.shortSteps/shortPain/shortTired/shortHelp`, full questions still sent). Tap the orb to record up to 25 s with `expo-audio` (same recorder as cheers). Orb is a japa-mala ring of 27 beads around a deep-green disc (`#17493A`, brown beads `#8A5A36`, saffron `#E8751A`), pure RN Animated — no images/gradients/native modules, based on Kush's MalaOrb design (`orb-preview.html`). States: idle (brown beads + white mic), listening (saffron beads pulse 1→1.04 + white stop square; the old stop badge overlay was removed), thinking (a saffron bead orbits the ring every 1.8 s + mic), speaking (5 white bars with staggered scaleY animation). Scaled by `size` (224 on assistant screen, 22 in map pill).
- UI style: Baloo 2 headings/buttons (loaded with `useFonts`), soft surfaces (`#EAF3EE`, `#F4F8F5`, `#FFF4E5`), 1px `#E4ECE7` borders, rounded cards, bottom sheets with a handle. Applied to `AssistantScreen.js`, `DindiScreen.js`, the check-in popup in `App.js` and the map assistant pill.
- Dindi tab (`DindiScreen.js`): overline + heading + subtitle (`dindi.subtitle`), deep-green hero card (total km, saffron flag badge, overlapping member avatars), soft-green "add people" card with icon + plus, `dindi.members` section label, white member cards (avatar, name, "You" chip, km + unit, progress bar, filled green listen button + soft saffron reply button). When alone: empty-state card with the walker illustration (`setup-walker.png`) in a circle, `dindi.emptyTitle`, hint and a green add button. New strings: `dindi.subtitle`, `dindi.members`, `dindi.emptyTitle`.
- Server (`wari-walk-server/app.py`): `POST /api/assistant/ask` (multipart with `audio` or JSON `text`; `deviceId`, `lang`, optional `history`, `context`, `trustedName`, `mood`) runs:
  1. **Saaras v4** `POST /speech-to-text` (`mode: "transcribe"`, language from app lang) → transcript. Clip is not stored.
  2. **Sarvam Prism** `POST /v2/systemone` (`model: "sarvam-prism"`): `urgent` (noul), `category` (choice: emergency/distress/health/fitness/smalltalk/other), `severity` (score 0–4), `call_family` (noul). Flag if `urgent`, `call_family` or `emergency` ≥ 0.35 → `triage.callFamily = true`. Prism failure never blocks the reply.
  3. **Sarvam 105B** `POST /v2/chat/completions` (`model: "sarvam-105b-conversations"`, `max_tokens: 300`, `temperature: 0.6`). System prompt: warm granddaughter tone, reply in user's language, 2–3 short sentences, no diagnosis/medicines, mention trusted person only when needed, walk numbers (km, steps today, next stop, days) as a readable sentence.
  4. **Bulbul v4 Flash** `POST /text-to-speech` (`output_audio_codec: "mp3"`, `pace: 0.9`, `enable_preprocessing: true`), per-language female persona (`ASSISTANT_SPEAKERS`: mr `neha_mr_narration`, hi `aparna_hi_customer`, bn `roopa_bn_conversational`, gu `pooja_gu_conversational`, kn `chaitra_kn_conversation`, ml `anagha_ml_companion`, od `rashmita_or_companion`, pa `harpreet_pa_narration`, ta `meenakshi_ta_narration`, te `sravani_te_companion`, en `aparna_en_companion`). MP3 saved in `assistant_audio/<32hex>.mp3`, served by `GET /api/assistant/audio/<name>`, deleted after 15 min.
- Daily cap per device: `ASSISTANT_DAILY_LIMIT` (default 100, UTC day), table `assistant_usage`. `ASSISTANT_MODEL` env can override the chat model.
- App: `assistant.js` (`askAssistant`, `loadTrusted`/`saveTrusted` in AsyncStorage `wari-walk/trusted`, `loadCheckin`/`saveCheckin` in `wari-walk/checkin`). Trusted person = name + phone saved **only on the phone**; Call button uses `tel:` link; SOS card also has Call 112. Call card appears when Prism flags `callFamily` or when SOS chip tapped; a small trusted-person call button is always visible in the assistant screen.
- Daily check-in: "आजचा दिवस कसा होता?" with छान / ठीक / बरं नाही. Shown once per day: (a) app open/foreground after 19:00, (b) when a stop is reached and its story sheet is closed (`pendingCheckin`). Any button saves mood and opens the assistant with a matching greeting (`assistant.greetGood/Okay/NotGood`); "बरं नाही" greeting invites her to say what happened, and Prism watches the reply.
- New i18n keys: `assistant.*`, `checkin.*`, `about.assistant` in `translate_ui.py` (English + hand-written Marathi; Mayura for the other 9).
- Tested locally with real Sarvam APIs: ~2 s per turn; Marathi voice question → transcript → reply + MP3; SOS text flagged `emergency` (urgent 0.98) → reply tells her to call Sneha/112; distress text flagged `callFamily`; Hindi reply reads numbers correctly; feminine verb forms (prompt asks for them). Server tests: 25 pass. Web Playwright test passed: map button, assistant open, trusted person save, chip reply + audio, SOS card, mic start/stop, check-in after closing a reached stop's story sheet, mood → assistant greeting, no repeat check-in after reload, no console errors (only the expected 422 from the fake mic).
- **Not yet uploaded to PythonAnywhere** — needs the new `app.py` only (no new pip packages). `assistant_audio/` is created automatically.

## Next steps

1. Upload to PythonAnywhere: `app.py`, `requirements.txt`, `stories_manifest.json`, `audio_mr.zip` (unzip to `audio/mr/`), add `SARVAM_API_KEY` + `DUB_BUDGET_MINUTES` to the WSGI file, `pip install --user -r requirements.txt`, reload. Then test a Hindi story on the phone.
2. **Step test:** install the debug APK, start tracking, close the app, walk 100 steps, reopen and compare.
3. Test the Dindi flow on two real phones (share link on WhatsApp → open → join → both see each other → send/hear a voice cheer).
4. Build the release APK (standalone, JS + 42 MP3s bundled).
5. Record a demo video.

## To check

- Ask my grandmother: does she carry her phone, which language, what would she like to hear?
- Verify every story line and each temple drawing against real photos.
- Route distances are placeholders (the mockup uses 250 km).

## Ideas set aside

Elder scam protection (second choice), real-time AI gym coach, bedtime reading lock, family quiz.
