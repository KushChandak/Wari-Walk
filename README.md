[README (1).md](https://github.com/user-attachments/files/36863951/README.1.md)
# Wari Walk

A walking app for elders that turns a daily walk into a virtual Pandharpur Wari, from Alandi to Pandharpur.

Built for the Sarvam AI Year-End Hackathon (track: Hit the Gym).

[Demo video](TODO) | [Android APK](TODO)

## Why

Step counts and fitness charts mean little to many elders. A journey they already know gives each walk a purpose: reaching the next village. The idea started with a grandmother who walks every morning.

## Features

- **Simple setup:** choose a language and a pilgrimage.
- **Automatic step counting:** the phone counts steps, so nothing has to be typed.
- **Journey map:** progress moves through villages along the route, with the distance between each stop.
- **Village stories:** each stop has a story, read aloud using Sarvam Bulbul.
- **Multiple languages:** the interface is available in 9 languages, translated with Sarvam Mayura.
- **Voice assistant:** elders can speak to the app instead of navigating menus.
- **Dindi (family):** family members take part in the journey together.
- **Saved progress:** the journey is stored on the phone.

## Use cases

- An elder building a daily walking habit.
- A person who finds reading difficult and prefers to listen.
- Family members who want to encourage a parent or grandparent, even from another city.
- Someone who cannot travel for the Wari but wants to follow its route.

## Sarvam AI

| Product | Use |
|---|---|
| Bulbul | Story narration |
| Mayura | Interface translation |
| Sarvam 105b & Saaras | Voice assistant |

## Tech stack

- React Native with Expo SDK 59 (Android)
- `expo-sensors` for step counting, `expo-audio` for playback, AsyncStorage for progress
- Flask server for the Dindi tab

## Setup

Requires Node.js, Python, Android Studio and an Android phone. Step counting needs a development build and does not work in Expo Go.

```bash
# App
npm install
npx expo run:android

# Server
pip install -r requirements.txt
export SARVAM_API_KEY=your_key
python app.py
```

## Limitations

- Android only.
- The phone must be carried, with activity permission granted.
- Stories have not yet been verified by experts on the Wari.
- Wari Walk is not a medical device. In case of chest pain, dizziness or breathlessness, stop walking and seek help (112 in India).

## Planned

- Story translation and narration in more languages
- Interactive and newly generated stories
- Kedarnath as a second pilgrimage

## Team

Kush and TODO, Mumbai.
