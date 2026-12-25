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

## Next steps

1. Confirm the blank Expo app runs.
2. **Step test:** make a development build, start tracking, close the app, walk 100 steps, reopen and compare.
3. Save progress with AsyncStorage.
4. Build the map screen, then stories with audio, then the Dindi tab (sample data is fine for a demo).
5. Record a demo video.

## To check

- Ask my grandmother: does she carry her phone, which language, what would she like to hear?
- Verify every story line and each temple drawing against real photos.
- Route distances are placeholders (the mockup uses 250 km).

## Ideas set aside

Elder scam protection (second choice), real-time AI gym coach, bedtime reading lock, family quiz.
