"""Generate UI translations with Sarvam AI Mayura (mayura:v1).

Put your key in a file named .env next to this script:
    SARVAM_API_KEY=your_key_here

Commands:
    python translate_ui.py --dry-run       # show what would be translated (no API calls)
    python translate_ui.py                 # translate missing strings and write translations.js
    python translate_ui.py --lang hi       # only one language (repeatable / comma separated)
    python translate_ui.py --force         # ignore the cache and translate everything again

How it works:
- English is the source. Marathi is written by hand (the app's first language).
- Mayura translates every English string into the other 9 languages it supports:
  Hindi, Bengali, Gujarati, Kannada, Malayalam, Odia, Punjabi, Tamil, Telugu.
- Results are cached in .translation_cache.json, so a failed run never pays twice.
- The script writes translations.js, which the app imports (i18n.js).
- The API key is only read from .env and never written into the app.

Placeholders in the English strings:
    #NAME#  -> a person's name
    $DINDI$ -> the word "Dindi" in that language (transliterated, not translated)
    &APP&   -> the app name "Wari Walk" in that language
    @WARI@  -> the word "Wari" in that language
    %LINK%  -> the invite link
Mayura keeps the surrounding symbols (#, $, &, @, %) even when it transliterates the
text inside, so the app can swap in the real value at runtime.
"""

import argparse
import json
import os
import pathlib
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent
CACHE_FILE = ROOT / ".translation_cache.json"
OUT_FILE = ROOT / "translations.js"

API_URL = "https://api.sarvam.ai/translate"
TRANSLIT_URL = "https://api.sarvam.ai/transliterate"
MODEL = "mayura:v1"
MODE = "formal"
SOURCE = "en-IN"
SLEEP_BETWEEN_CALLS = 1.05  # translation limit is 60 requests per minute

# code, native name, English name, Mayura language code
LANGUAGES = [
    ("mr", "मराठी", "Marathi", "mr-IN"),
    ("hi", "हिन्दी", "Hindi", "hi-IN"),
    ("bn", "বাংলা", "Bengali", "bn-IN"),
    ("gu", "ગુજરાતી", "Gujarati", "gu-IN"),
    ("kn", "ಕನ್ನಡ", "Kannada", "kn-IN"),
    ("ml", "മലയാളം", "Malayalam", "ml-IN"),
    ("od", "ଓଡ଼ିଆ", "Odia", "od-IN"),
    ("pa", "ਪੰਜਾਬੀ", "Punjabi", "pa-IN"),
    ("ta", "தமிழ்", "Tamil", "ta-IN"),
    ("te", "తెలుగు", "Telugu", "te-IN"),
    ("en", "English", "English", "en-IN"),
]

# Names, not words to translate. These are their spellings in each script
# (from Sarvam Transliteration, with small fixes).
DINDI_WORD = {
    "mr": "दिंडी",
    "hi": "दिंडी",
    "bn": "দিন্ডি",
    "gu": "દિંડી",
    "kn": "ದಿಂಡಿ",
    "ml": "ദണ്ഡി",
    "od": "ଦିଣ୍ଡି",
    "pa": "ਦਿੰਦੀ",
    "ta": "திண்டி",
    "te": "దింది",
    "en": "Dindi",
}

WARI_WORD = {
    "mr": "वारी",
    "hi": "वारी",
    "bn": "ওয়ারি",
    "gu": "વારી",
    "kn": "ವಾರಿ",
    "ml": "വാരി",
    "od": "ୱାରୀ",
    "pa": "ਵਾਰੀ",
    "ta": "வாரி",
    "te": "వారి",
    "en": "Wari",
}

APP_NAME = {
    "mr": "वारी वॉक",
    "hi": "वारी वॉक",
    "bn": "ওয়ারি ওয়াক",
    "gu": "વારી વોક",
    "kn": "ವಾರೀ ವಾಕ್",
    "ml": "വാരി വാക്ക്",
    "od": "ୱାରୀ ୱାକ୍",
    "pa": "ਵਾਰੀ ਵਾਕ",
    "ta": "வாரீ வாக்",
    "te": "వారి వాక్",
    "en": "Wari Walk",
}

# key, English (source for Mayura), Marathi (hand-written)
UI = [
    # Common
    ("km", "km", "किमी"),
    ("kmToGo", "km left", "किमी बाकी"),
    ("days", "days", "दिवस"),
    ("close", "Close", "बंद करा"),
    ("cancel", "Cancel", "रद्द करा"),
    ("pleaseWait", "Please wait…", "थांबा…"),
    ("retry", "Tap to retry", "पुन्हा प्रयत्न करा"),
    ("you", "You", "तुम्ही"),
    ("listen", "Listen", "ऐका"),
    ("pause", "Pause", "थांबा"),
    ("stop", "Stop", "थांबा"),

    # Setup
    ("setup.greeting", "Ram Krishna Hari!", "राम कृष्ण हरी!"),
    ("setup.greetingKedarnath", "Har Har Mahadev!", "हर हर महादेव!"),
    ("setup.chooseLanguage", "Choose your language", "भाषा निवडा"),
    ("setup.choosePilgrimage", "Choose your pilgrimage", "यात्रा निवडा"),
    ("setup.pandharpurWari", "^PANDHARPUR^ @WARI@", "पंढरपूर वारी"),
    ("setup.alandiToPandharpur", "From ~ALANDI~ to ^PANDHARPUR^", "आळंदी ते पंढरपूर"),
    ("setup.kedarnathYatra", "Kedarnath Yatra", "केदारनाथ यात्रा"),
    ("setup.haridwarToKedarnath", "From Haridwar to Kedarnath", "हरिद्वार ते केदारनाथ"),
    ("setup.kedarnathSoon", "Kedarnath: coming soon", "केदारनाथ: लवकरच"),
    ("setup.vaishnoDeviSoon", "Vaishno Devi: coming soon", "वैष्णोदेवी: लवकरच"),
    ("setup.startWalking", "Start walking", "वारी सुरू करा"),
    ("setup.choosePilgrimageFirst", "Choose a pilgrimage", "आधी यात्रा निवडा"),
    ("setup.letsGo", "Let's go!", "चला माऊली!"),
    ("setup.letsGoKedarnath", "Let's go to Kedarnath!", "चला, केदारनाथला!"),
    ("setup.wariStarted", "Your ^PANDHARPUR^ @WARI@ has started.", "तुमची पंढरपूर वारी सुरू झाली."),
    ("setup.kedarnathStarted", "Your Kedarnath yatra has started.", "तुमची केदारनाथ यात्रा सुरू झाली."),
    ("setup.back", "Back", "मागे"),

    # Map
    ("map.wariComplete", "@WARI@ complete!", "वारी पूर्ण!"),
    ("map.yatraComplete", "Yatra complete!", "यात्रा पूर्ण!"),
    ("map.nextPlace", "Next stop: #NAME#", "पुढचं स्थान: #NAME#"),
    ("map.nextVillage", "Next village: #NAME#", "पुढचे गाव: #NAME#"),
    ("map.stepsToday", "Today's steps", "पावले आज"),
    ("map.checkingSteps", "Checking your step count…", "पावले मोजत आहे…"),
    ("map.allowSteps", "Allow the app to count your steps", "पावलांची परवानगी द्या"),
    ("map.allowStepsSettings", "Allow step counting in Settings", "सेटिंग्जमध्ये परवानगी द्या"),
    ("map.stepsUnavailable", "Step counting is not available on this phone", "पावले मोजणे या फोनवर उपलब्ध नाही"),
    ("map.demoWalk", "Demo: walk ahead", "डेमो: चालत राहा"),

    # Tabs
    ("tab.walk", "@WARI@", "वारी"),
    ("tab.yatra", "Yatra", "यात्रा"),
    ("tab.stories", "Stories", "गोष्टी"),
    ("tab.dindi", "$DINDI$", "दिंडी"),

    # Stories
    ("stories.heading", "Stories and stamps", "गोष्टी आणि शिक्के"),
    ("stories.note", "Story text and audio are in Marathi.", "गोष्टीचा मजकूर आणि आवाज मराठीत आहे."),
    ("stories.dubbing", "Dubbing the story…", "गोष्ट दुभाषित होत आहे…"),
    ("stories.dubWait", "The first time takes about a minute.", "पहिल्यांदा सुमारे एक मिनिट लागते."),
    ("stories.dubFailed", "Could not dub this story.", "ही गोष्ट दुभाषित करता आली नाही."),
    ("stories.listenMarathi", "Listen in Marathi", "मराठीत ऐका"),
    ("stories.listenMarathiFallback", "Play Marathi audio (dubbing unavailable)", "मराठी आवाज ऐका (दुभाषण उपलब्ध नाही)"),
    ("stories.dubFallbackNote", "Dubbing is unavailable right now, so the Marathi text and audio are shown.", "दुभाषण आत्ता उपलब्ध नाही, म्हणून मराठी मजकूर आणि आवाज दाखवले आहेत."),
    ("stories.dubLimit", "Dubbing limit reached for now.", "आत्तासाठी दुभाषणाची मर्यादा पूर्ण झाली."),
    ("stories.dubNotConfigured", "Dubbing is not set up on the server.", "सर्व्हरवर दुभाषण सेट केलेले नाही."),
    ("stories.dubDone", "Audio and text are in your language.", "आवाज आणि मजकूर तुमच्या भाषेत आहे."),
    ("stories.dubHint", "Tap a story to dub it in your language.", "गोष्टीवर टॅप करा आणि ती तुमच्या भाषेत ऐका."),
    ("stories.dubServerError", "Could not reach the server.", "सर्व्हरशी संपर्क होत नाही."),
    ("stories.allStories", "All stories", "सर्व गोष्टी"),

    # About (kept in English for every language except Marathi)
    ("about.art", "Art: AI generated, Microsoft Fluent Emoji (MIT). Map: @svg-maps/india (CC BY 4.0).",
     "कला: AI निर्मित, Microsoft Fluent Emoji (MIT). नकाशा: @svg-maps/india (CC BY 4.0)."),
    ("about.audio", "Story audio: Sarvam AI Bulbul TTS (Marathi, voice neha_mr_narration).",
     "गोष्टींचा आवाज: Sarvam AI Bulbul TTS (मराठी, आवाज neha_mr_narration)."),
    ("about.translations", "UI translations: Sarvam AI Mayura.", "UI भाषांतरे: Sarvam AI Mayura."),
    ("about.changeYatra", "Change yatra", "यात्रा बदला"),
    ("about.changeYatraHint", "Choose another pilgrimage", "दुसरी यात्रा निवडा"),
    ("about.assistant", "Voice assistant: Sarvam AI Saaras (speech to text), Sarvam 105B (answers), Bulbul (voice) and Prism (safety check).",
     "आवाज सहाय्यक: Sarvam AI Saaras (बोलणे ओळखणे), Sarvam 105B (उत्तरे), Bulbul (आवाज) आणि Prism (सुरक्षा तपासणी)."),

    # Dindi
    ("dindi.heading", "Our $DINDI$", "आपली दिंडी"),
    ("dindi.subtitle", "Walk together, cheer each other", "एकत्र चाला, एकमेकांना हौस द्या"),
    ("dindi.members", "Members", "सदस्य"),
    ("dindi.emptyTitle", "No one in your $DINDI$ yet", "दिंडीत अजून कोणी नाही"),
    ("dindi.walkedTogether", "We walked together", "आपण मिळून चाललो"),
    ("dindi.addPeople", "Add family and friends", "माणसे जोडा"),
    ("dindi.inYourDindi", "In your $DINDI$", "दिंडीत"),
    ("dindi.hearCheer", "Listen to encouragement", "शाब्बासकी ऐका"),
    ("dindi.new", "new", "नवीन"),
    ("dindi.reply", "Reply with voice", "उत्तर द्या"),
    ("dindi.cheerSent", "Your encouragement was sent", "तुमची शाब्बासकी पाठवली"),
    ("dindi.emptyHint", "No one yet. Tap 'Add family and friends', send the link on WhatsApp, and they'll be added to your $DINDI$.",
     "अजून कोणी नाही. 'माणसे जोडा' दाबा, लिंक व्हॉट्सअॅपवर पाठवा आणि ते तुमच्या दिंडीत जोडले जातील."),
    ("dindi.joinTitle", "Join the $DINDI$", "दिंडीत सामील व्हा"),
    ("dindi.invitedYou", "#NAME# invited you to their $DINDI$.", "#NAME# तुम्हाला आपल्या दिंडीत जोडत आहेत."),
    ("dindi.yourName", "Your name", "तुमचे नाव"),
    ("dindi.nameHint", "People in the $DINDI$ will see you by this name.", "दिंडीतले लोक तुम्हाला या नावाने पाहतील."),
    ("dindi.join", "Join now", "सामील व्हा"),
    ("dindi.notNow", "Not now", "नको"),
    ("dindi.next", "Next", "पुढे"),
    ("dindi.sendCheer", "Send voice encouragement", "शाब्बासकी पाठवा"),
    ("dindi.willHearVoice", "#NAME# will hear your voice.", "#NAME# यांना तुमचा आवाज ऐकू येईल."),
    ("dindi.record", "Record voice", "रेकॉर्ड करा"),
    ("dindi.recordHint", "Tap and speak for up to 15 seconds.", "दाबा आणि १५ सेकंदांपर्यंत बोला."),
    ("dindi.send", "Send it", "पाठवा"),
    ("dindi.sending", "Sending…", "पाठवत आहे…"),
    ("dindi.recordAgain", "Record again", "पुन्हा रेकॉर्ड करा"),
    ("dindi.inviteMessage", "Join my $DINDI$ on &APP&: %LINK%", "वारी वॉकवर माझ्या दिंडीत सामील व्हा: %LINK%"),
    ("dindi.inviteTitle", "&APP& $DINDI$", "वारी वॉक दिंडी"),
    ("dindi.invalidLink", "This invite link is invalid or was not found.", "ही लिंक चुकीची आहे किंवा सापडली नाही."),
    ("dindi.ownLink", "That's your own invite link.", "ही तुमचीच लिंक आहे."),
    ("dindi.nowInSameDindi", "You and #NAME# are now in the same $DINDI$!", "तुम्ही आणि #NAME# आता एका दिंडीत आहात!"),
    ("dindi.cheerSentTo", "Encouragement sent to #NAME#!", "#NAME# यांना शाब्बासकी पाठवली!"),
    ("dindi.micPermission", "Please allow microphone access.", "मायक्रोफोनची परवानगी द्या."),
    ("dindi.recordStartFailed", "Could not start recording.", "रेकॉर्डिंग सुरू होऊ शकली नाही."),
    ("dindi.recordNotSaved", "The recording was not saved.", "रेकॉर्डिंग जतन झाली नाही."),
    ("dindi.recordStopFailed", "Could not stop recording.", "रेकॉर्डिंग थांबवता आली नाही."),
    ("dindi.serverNotSet", "The server address is not set yet.", "सर्व्हरचा पत्ता सेट केलेला नाही."),
    ("dindi.serverTimeout", "The server did not respond. Try again.", "सर्व्हरने उत्तर दिले नाही. पुन्हा प्रयत्न करा."),
    ("dindi.notInDindi", "This person is not in your $DINDI$.", "हे व्यक्ती तुमच्या दिंडीत नाहीत."),
    ("dindi.serverError", "Couldn't reach the server. Check the internet and try again.",
     "सर्व्हरशी संपर्क होत नाही. इंटरनेट तपासा आणि पुन्हा प्रयत्न करा."),
    ("dindi.yatraComplete", "Your yatra is complete! Share the joy with your $DINDI$.",
     "तुमची यात्रा पूर्ण झाली! आनंद तुमच्या दिंडीला सांगा."),

    # Recap
    ("recap.title", "Yatra complete!", "यात्रा पूर्ण!"),
    ("recap.congrats", "Congratulations!", "अभिनंदन!"),
    ("recap.reached", "You reached #NAME#", "तुम्ही #NAME# येथे पोहोचलात"),
    ("recap.steps", "Steps walked", "चाललेली पावले"),
    ("recap.distance", "Distance travelled", "पार केलेले अंतर"),
    ("recap.days", "Days", "दिवस"),
    ("recap.stamps", "Stamps collected", "मिळवलेले शिक्के"),
    ("recap.seeStories", "See stories", "गोष्टी पहा"),
    ("recap.walkAgain", "Walk again", "पुन्हा चाला"),
    ("recap.backToMap", "Back to map", "नकाशावर परत"),
    ("recap.resetTitle", "Start again?", "पुन्हा सुरू करायचं?"),
    ("recap.resetMessage", "This will clear your steps and stamps for this yatra.",
     "यामुळे या यात्रेतील पावले आणि शिक्के पुसले जातील."),
    ("recap.reset", "Reset", "रीसेट करा"),
    ("recap.openDindi", "Open $DINDI$", "दिंडी पहा"),

    # Voice assistant
    ("assistant.button", "Assistant", "सहाय्यक"),
    ("assistant.title", "Wari assistant", "वारी सहाय्यक"),
    ("assistant.tapToSpeak", "Tap and speak", "दाबा आणि बोला"),
    ("assistant.listening", "Listening… tap to stop", "ऐकत आहे… थांबवण्यासाठी दाबा"),
    ("assistant.thinking", "Thinking…", "विचार करत आहे…"),
    ("assistant.you", "You", "तुम्ही"),
    ("assistant.assistant", "Assistant", "सहाय्यक"),
    ("assistant.replay", "Play again", "पुन्हा ऐका"),
    ("assistant.stop", "Stop", "थांबा"),
    ("assistant.chipSteps", "How much did I walk today?", "आज किती चालले?"),
    ("assistant.chipPain", "My legs hurt", "पाय दुखतात"),
    ("assistant.chipTired", "I am tired", "थकले आहे"),
    ("assistant.chipHelp", "I need help", "मला मदत हवी"),
    ("assistant.shortSteps", "Steps", "पावले"),
    ("assistant.shortPain", "Legs hurt", "पाय दुखतात"),
    ("assistant.shortTired", "Tired", "थकले"),
    ("assistant.shortHelp", "Help", "मदत"),
    ("assistant.sosTitle", "Call someone you trust", "आपल्या माणसाला बोलवा"),
    ("assistant.sosText", "Tap to call. If it is an emergency, call 112.", "फोन करण्यासाठी दाबा. आपत्कालीन परिस्थितीत 112 वर फोन करा."),
    ("assistant.callName", "Call #NAME#", "#NAME# यांना फोन करा"),
    ("assistant.call112", "Call 112", "112 वर फोन करा"),
    ("assistant.addTrusted", "Add a trusted person", "विश्वासू व्यक्ती जोडा"),
    ("assistant.trustedName", "Name", "नाव"),
    ("assistant.trustedPhone", "Phone number", "फोन नंबर"),
    ("assistant.saveTrusted", "Save", "जतन करा"),
    ("assistant.editTrusted", "Change", "बदला"),
    ("assistant.trustedHint", "This person will be shown when you need help.", "मदत हवी असताना ही व्यक्ती दाखवली जाईल."),
    ("assistant.disclaimer", "This is not medical advice.", "हे वैद्यकीय सल्ला नाही."),
    ("assistant.micPermission", "Please allow microphone access.", "मायक्रोफोनची परवानगी द्या."),
    ("assistant.recordFailed", "Could not start recording.", "रेकॉर्डिंग सुरू होऊ शकली नाही."),
    ("assistant.error", "Could not get an answer. Try again.", "उत्तर मिळाले नाही. पुन्हा प्रयत्न करा."),
    ("assistant.timeout", "The server did not respond. Try again.", "सर्व्हरने उत्तर दिले नाही. पुन्हा प्रयत्न करा."),
    ("assistant.limit", "The assistant is resting for today. Try again tomorrow.", "सहाय्यक आज थांबला आहे. उद्या पुन्हा प्रयत्न करा."),
    ("assistant.notConfigured", "The assistant is not set up on the server.", "सर्व्हरवर सहाय्यक सेट केलेला नाही."),
    ("assistant.noSpeech", "I could not hear anything. Please try again.", "काही ऐकू आले नाही. पुन्हा प्रयत्न करा."),
    ("assistant.greetGood", "I am happy you had a good day! What would you like to ask?", "तुमचा दिवस छान गेला हे ऐकून बरं वाटलं! काय विचारायचं आहे?"),
    ("assistant.greetOkay", "Thank you for telling me. How are you feeling now?", "सांगितल्याबद्दल धन्यवाद. आता कसं वाटतंय?"),
    ("assistant.greetNotGood", "I am here with you. Tell me what happened.", "मी तुमच्यासोबत आहे. काय झालं ते सांगा."),
    ("assistant.greetHello", "Ram Krishna Hari! Tap the mic and ask me anything.", "राम कृष्ण हरी! मायक्रोफोन दाबा आणि काहीही विचारा."),

    # Daily check-in
    ("checkin.title", "How was your day?", "आजचा दिवस कसा होता?"),
    ("checkin.question", "Tap how you feel today.", "आज कसं वाटतंय ते दाबा."),
    ("checkin.good", "Good", "छान"),
    ("checkin.okay", "Okay", "ठीक"),
    ("checkin.notGood", "Not good", "बरं नाही"),
    ("checkin.later", "Not now", "नको"),

    # Stops (transliterated, not translated)
    ("stop.alandi", "Alandi", "आळंदी"),
    ("stop.pune", "Pune", "पुणे"),
    ("stop.saswad", "Saswad", "सासवड"),
    ("stop.jejuri", "Jejuri", "जेजुरी"),
    ("stop.lonand", "Lonand", "लोणंद"),
    ("stop.taradgaon", "Taradgaon", "तरडगाव"),
    ("stop.phaltan", "Phaltan", "फलटण"),
    ("stop.barad", "Barad", "बरड"),
    ("stop.natepute", "Natepute", "नातेपुते"),
    ("stop.malshiras", "Malshiras", "माळशिरस"),
    ("stop.velapur", "Velapur", "वेळापूर"),
    ("stop.bhandishegaon", "Bhandishegaon", "भंडीशेगाव"),
    ("stop.wakhari", "Wakhari", "वाखरी"),
    ("stop.pandharpur", "Pandharpur", "पंढरपूर"),
    ("stop.haridwar", "Haridwar", "हरिद्वार"),
    ("stop.rishikesh", "Rishikesh", "ऋषिकेश"),
    ("stop.devprayag", "Devprayag", "देवप्रयाग"),
    ("stop.srinagar", "Srinagar", "श्रीनगर"),
    ("stop.rudraprayag", "Rudraprayag", "रुद्रप्रयाग"),
    ("stop.ukhimath", "Ukhimath", "उखीमठ"),
    ("stop.guptkashi", "Guptkashi", "गुप्तकाशी"),
    ("stop.sonprayag", "Sonprayag", "सोनप्रयाग"),
    ("stop.gaurikund", "Gaurikund", "गौरीकुंड"),
    ("stop.kedarnath", "Kedarnath", "केदारनाथ"),
]

TOKEN_CHARS = "#$&@%~^"

# Keys that are built from the language names instead of being translated
SKIP_KEYS = {"dindi.inviteTitle", "tab.dindi", "tab.walk", "setup.pandharpurWari", "about.art", "about.audio", "about.translations"}

# Place names are transliterated (spelled in each script), not translated
STOP_KEYS = {key for key, _, _ in UI if key.startswith("stop.")}

# Language/key pairs that are always overridden below (skip the API call)
SKIP_PAIRS = {
    ("gu", "dindi.inviteMessage"),
    ("kn", "setup.alandiToPandharpur"),
    ("kn", "setup.wariStarted"),
}

# Manual fixes after reviewing Mayura's output: (language code, key) -> text.
# Re-run `python translate_ui.py` (all cache hits, no API calls) to apply them.
OVERRIDES = {
    # Hindi
    ("hi", "km"): "किमी",
    ("hi", "kmToGo"): "किमी बाकी",
    ("hi", "close"): "बंद करें",
    ("hi", "cancel"): "रद्द करें",
    ("hi", "pause"): "रोकें",
    ("hi", "stop"): "रोकें",
    ("hi", "setup.chooseLanguage"): "अपनी भाषा चुनें",
    ("hi", "setup.choosePilgrimage"): "अपनी तीर्थयात्रा चुनें",
    ("hi", "setup.kedarnathSoon"): "केदारनाथ: जल्द आ रहा है",
    ("hi", "setup.vaishnoDeviSoon"): "वैष्णो देवी: जल्द आ रहा है",
    ("hi", "setup.choosePilgrimageFirst"): "पहले तीर्थयात्रा चुनें",
    ("hi", "setup.wariStarted"): "आपकी पंढरपुर वारी शुरू हो गई है।",
    ("hi", "map.wariComplete"): "वारी पूरी हो गई!",
    ("hi", "map.checkingSteps"): "आपके कदम गिने जा रहे हैं…",
    ("hi", "map.allowSteps"): "ऐप को आपके कदम गिनने दें",
    ("hi", "map.allowStepsSettings"): "सेटिंग्स में कदम गिनने की अनुमति दें",
    ("hi", "map.stepsUnavailable"): "इस फ़ोन पर कदम गिनना उपलब्ध नहीं है",
    ("hi", "map.demoWalk"): "डेमो: आगे चलें",
    ("hi", "stories.heading"): "कहानियाँ और मोहरें",
    ("hi", "dindi.heading"): "हमारी दिंडी",
    ("hi", "dindi.walkedTogether"): "हम साथ मिलकर चले",
    ("hi", "dindi.addPeople"): "परिवार और मित्रों को जोड़ें",
    ("hi", "dindi.inYourDindi"): "आपकी दिंडी में",
    ("hi", "dindi.hearCheer"): "प्रोत्साहन सुनें",
    ("hi", "dindi.reply"): "आवाज़ में जवाब दें",
    ("hi", "dindi.cheerSent"): "आपका प्रोत्साहन भेज दिया गया है",
    ("hi", "dindi.emptyHint"): "अभी कोई नहीं है। 'परिवार और मित्रों को जोड़ें' पर टैप करें, व्हाट्सएप पर लिंक भेजें, और वे आपकी दिंडी में जुड़ जाएँगे।",
    ("hi", "dindi.joinTitle"): "दिंडी में शामिल हों",
    ("hi", "dindi.invitedYou"): "#NAME# ने आपको अपनी दिंडी में आमंत्रित किया है।",
    ("hi", "dindi.nameHint"): "दिंडी में लोग आपको इस नाम से देखेंगे।",
    ("hi", "dindi.join"): "शामिल हों",
    ("hi", "dindi.notNow"): "अभी नहीं",
    ("hi", "dindi.next"): "आगे",
    ("hi", "dindi.sendCheer"): "आवाज़ में प्रोत्साहन भेजें",
    ("hi", "dindi.willHearVoice"): "#NAME# आपकी आवाज़ सुनेंगे।",
    ("hi", "dindi.record"): "आवाज़ रिकॉर्ड करें",
    ("hi", "dindi.recordHint"): "१५ सेकंड तक टैप करें और बोलें।",
    ("hi", "dindi.send"): "भेजें",
    ("hi", "dindi.sending"): "भेजा जा रहा है…",
    ("hi", "dindi.recordAgain"): "फिर से रिकॉर्ड करें",
    ("hi", "dindi.inviteMessage"): "वारी वॉक पर मेरी दिंडी में शामिल हों: %LINK%",
    ("hi", "dindi.nowInSameDindi"): "आप और #NAME# अब एक ही दिंडी में हैं!",
    ("hi", "dindi.cheerSentTo"): "#NAME# को प्रोत्साहन भेजा गया!",
    ("hi", "dindi.micPermission"): "कृपया माइक्रोफ़ोन की अनुमति दें।",
    ("hi", "dindi.recordStartFailed"): "रिकॉर्डिंग शुरू नहीं हो सकी।",
    ("hi", "dindi.recordNotSaved"): "रिकॉर्डिंग सेव नहीं हुई।",
    ("hi", "dindi.recordStopFailed"): "रिकॉर्डिंग रोकी नहीं जा सकी।",
    ("hi", "dindi.serverNotSet"): "सर्वर का पता अभी सेट नहीं है।",
    ("hi", "dindi.serverTimeout"): "सर्वर ने जवाब नहीं दिया। फिर कोशिश करें।",
    ("hi", "dindi.notInDindi"): "यह व्यक्ति आपकी दिंडी में नहीं है।",
    ("hi", "dindi.serverError"): "सर्वर से संपर्क नहीं हो रहा। इंटरनेट जाँचें और फिर कोशिश करें।",
    ("hi", "stop.alandi"): "आलंदी",
    ("hi", "stop.saswad"): "सासवड",
    ("hi", "stop.phaltan"): "फलटण",
    ("hi", "stop.malshiras"): "मालशिरस",
    ("hi", "stop.velapur"): "वेलापूर",
    ("hi", "stop.bhandishegaon"): "भंडीशेगाव",
    ("hi", "stop.pandharpur"): "पंढरपूर",
    ("hi", "stories.dubbing"): "कहानी डब हो रही है…",
    ("hi", "stories.dubLimit"): "अभी के लिए डबिंग की सीमा पूरी हो गई है।",
    ("hi", "stories.dubDone"): "ऑडियो और टेक्स्ट आपकी भाषा में हैं।",

    # Bengali
    ("bn", "km"): "কিমি",
    ("bn", "kmToGo"): "কিমি বাকি",
    ("bn", "close"): "বন্ধ করুন",
    ("bn", "cancel"): "বাতিল করুন",
    ("bn", "pause"): "বিরতি দিন",
    ("bn", "stop"): "থামান",
    ("bn", "setup.chooseLanguage"): "আপনার ভাষা বেছে নিন",
    ("bn", "setup.choosePilgrimage"): "তীর্থযাত্রা বেছে নিন",
    ("bn", "setup.startWalking"): "হাঁটা শুরু করুন",
    ("bn", "setup.choosePilgrimageFirst"): "আগে তীর্থযাত্রা বেছে নিন",
    ("bn", "setup.letsGo"): "চলো যাই!",
    ("bn", "map.stepsToday"): "আজকের পদক্ষেপ",
    ("bn", "map.checkingSteps"): "আপনার পদক্ষেপ গণনা করা হচ্ছে…",
    ("bn", "map.allowSteps"): "অ্যাপকে আপনার পদক্ষেপ গণনা করতে দিন",
    ("bn", "map.allowStepsSettings"): "সেটিংসে পদক্ষেপ গণনার অনুমতি দিন",
    ("bn", "map.stepsUnavailable"): "এই ফোনে পদক্ষেপ গণনা উপলব্ধ নয়",
    ("bn", "map.demoWalk"): "ডেমো: সামনে এগিয়ে যান",
    ("bn", "stories.heading"): "গল্প ও সিলমোহর",
    ("bn", "dindi.heading"): "আমাদের দিন্ডি",
    ("bn", "dindi.walkedTogether"): "আমরা একসাথে হেঁটেছি",
    ("bn", "dindi.addPeople"): "পরিবার ও বন্ধুদের যোগ করুন",
    ("bn", "dindi.inYourDindi"): "আপনার দিন্ডিতে",
    ("bn", "dindi.hearCheer"): "উৎসাহ শুনুন",
    ("bn", "dindi.reply"): "কণ্ঠে উত্তর দিন",
    ("bn", "dindi.cheerSent"): "আপনার উৎসাহ পাঠানো হয়েছে",
    ("bn", "dindi.emptyHint"): "এখনও কেউ নেই। 'পরিবার ও বন্ধুদের যোগ করুন'-এ ট্যাপ করুন, হোয়াটসঅ্যাপে লিংক পাঠান, তারাই আপনার দিন্ডিতে যুক্ত হবে।",
    ("bn", "dindi.joinTitle"): "দিন্ডিতে যোগ দিন",
    ("bn", "dindi.invitedYou"): "#NAME# আপনাকে নিজের দিন্ডিতে আমন্ত্রণ জানিয়েছে।",
    ("bn", "dindi.nameHint"): "দিন্ডির লোকেরা আপনাকে এই নামে দেখবে।",
    ("bn", "dindi.join"): "যোগ দিন",
    ("bn", "dindi.notNow"): "এখন নয়",
    ("bn", "dindi.next"): "পরবর্তী",
    ("bn", "dindi.sendCheer"): "কণ্ঠে উৎসাহ পাঠান",
    ("bn", "dindi.willHearVoice"): "#NAME# আপনার কণ্ঠস্বর শুনবে।",
    ("bn", "dindi.record"): "কণ্ঠ রেকর্ড করুন",
    ("bn", "dindi.send"): "পাঠান",
    ("bn", "dindi.sending"): "পাঠানো হচ্ছে…",
    ("bn", "dindi.recordAgain"): "আবার রেকর্ড করুন",
    ("bn", "dindi.inviteMessage"): "ওয়ারি ওয়াকে আমার দিন্ডিতে যোগ দিন: %LINK%",
    ("bn", "dindi.ownLink"): "এটি আপনার নিজের আমন্ত্রণ লিংক।",
    ("bn", "dindi.nowInSameDindi"): "আপনি এবং #NAME# এখন একই দিন্ডিতে আছেন!",
    ("bn", "dindi.cheerSentTo"): "#NAME#-কে উৎসাহ পাঠানো হয়েছে!",
    ("bn", "dindi.serverNotSet"): "সার্ভার ঠিকানা এখনও সেট হয়নি।",
    ("bn", "dindi.notInDindi"): "এই ব্যক্তি আপনার দিন্ডিতে নেই।",
    ("bn", "stop.saswad"): "সাসবদ",
    ("bn", "stop.taradgaon"): "তারাদগাঁও",
    ("bn", "stop.barad"): "বরদ",
    ("bn", "stop.pandharpur"): "পান্ধারপুর",
    ("bn", "stories.dubDone"): "অডিও এবং টেক্সট আপনার ভাষায় আছে।",

    # Gujarati
    ("gu", "km"): "કિમી",
    ("gu", "kmToGo"): "કિમી બાકી",
    ("gu", "close"): "બંધ કરો",
    ("gu", "cancel"): "રદ કરો",
    ("gu", "pause"): "થોભો",
    ("gu", "stop"): "થોભો",
    ("gu", "setup.chooseLanguage"): "તમારી ભાષા પસંદ કરો",
    ("gu", "setup.choosePilgrimage"): "તમારું તીર્થ પસંદ કરો",
    ("gu", "setup.kedarnathSoon"): "કેદારનાથ: ટૂંક સમયમાં આવે છે",
    ("gu", "setup.vaishnoDeviSoon"): "વૈષ્ણોદેવી: ટૂંક સમયમાં આવે છે",
    ("gu", "setup.choosePilgrimageFirst"): "પહેલા તીર્થ પસંદ કરો",
    ("gu", "setup.letsGo"): "ચાલો જઈએ!",
    ("gu", "setup.back"): "પાછળ",
    ("gu", "setup.wariStarted"): "તમારી પંઢરપુર વારી શરૂ થઈ ગઈ છે.",
    ("gu", "map.wariComplete"): "વારી પૂર્ણ થઈ!",
    ("gu", "map.checkingSteps"): "તમારા પગલાં ગણાઈ રહ્યાં છે…",
    ("gu", "map.allowSteps"): "એપને તમારા પગલાં ગણવા દો",
    ("gu", "map.allowStepsSettings"): "સેટિંગ્સમાં પગલાં ગણવાની પરવાનગી આપો",
    ("gu", "map.stepsUnavailable"): "આ ફોન પર પગલાં ગણવાનું ઉપલબ્ધ નથી",
    ("gu", "map.demoWalk"): "ડેમો: આગળ ચાલો",
    ("gu", "tab.stories"): "વાર્તાઓ",
    ("gu", "stories.heading"): "વાર્તાઓ અને મુદ્રાઓ",
    ("gu", "dindi.heading"): "અમારી દિંડી",
    ("gu", "dindi.walkedTogether"): "અમે સાથે ચાલ્યા",
    ("gu", "dindi.addPeople"): "પરિવાર અને મિત્રોને જોડો",
    ("gu", "dindi.inYourDindi"): "તમારી દિંડીમાં",
    ("gu", "dindi.hearCheer"): "પ્રોત્સાહન સાંભળો",
    ("gu", "dindi.new"): "નવું",
    ("gu", "dindi.reply"): "અવાજમાં જવાબ આપો",
    ("gu", "dindi.cheerSent"): "તમારું પ્રોત્સાહન મોકલાયું છે",
    ("gu", "dindi.emptyHint"): "હજુ કોઈ નથી. 'પરિવાર અને મિત્રોને જોડો' દબાવો, વોટ્સએપ પર લિંક મોકલો અને તેઓ તમારી દિંડીમાં જોડાઈ જશે.",
    ("gu", "dindi.joinTitle"): "દિંડીમાં જોડાઓ",
    ("gu", "dindi.invitedYou"): "#NAME# તમને પોતાની દિંડીમાં આમંત્રિત કરે છે.",
    ("gu", "dindi.yourName"): "તમારું નામ",
    ("gu", "dindi.nameHint"): "દિંડીના લોકો તમને આ નામથી જોશે.",
    ("gu", "dindi.join"): "જોડાઓ",
    ("gu", "dindi.notNow"): "હાલ નહીં",
    ("gu", "dindi.next"): "આગળ",
    ("gu", "dindi.sendCheer"): "અવાજમાં પ્રોત્સાહન મોકલો",
    ("gu", "dindi.willHearVoice"): "#NAME# તમારો અવાજ સાંભળશે.",
    ("gu", "dindi.record"): "અવાજ રેકોર્ડ કરો",
    ("gu", "dindi.recordHint"): "ટેપ કરો અને ૧૫ સેકન્ડ સુધી બોલો.",
    ("gu", "dindi.send"): "મોકલો",
    ("gu", "dindi.sending"): "મોકલાઈ રહ્યું છે…",
    ("gu", "dindi.recordAgain"): "ફરીથી રેકોર્ડ કરો",
    ("gu", "dindi.inviteMessage"): "વારી વોક પર મારી દિંડીમાં જોડાઓ: %LINK%",
    ("gu", "dindi.ownLink"): "આ તમારી પોતાની આમંત્રણ લિંક છે.",
    ("gu", "dindi.nowInSameDindi"): "તમે અને #NAME# હવે એક જ દિંડીમાં છો!",
    ("gu", "dindi.cheerSentTo"): "#NAME# ને પ્રોત્સાહન મોકલાયું!",
    ("gu", "dindi.micPermission"): "કૃપા કરીને માઇક્રોફોનની પરવાનગી આપો.",
    ("gu", "dindi.recordStartFailed"): "રેકોર્ડિંગ શરૂ થઈ શક્યું નહીં.",
    ("gu", "dindi.recordNotSaved"): "રેકોર્ડિંગ સાચવાયું નહીં.",
    ("gu", "dindi.recordStopFailed"): "રેકોર્ડિંગ બંધ થઈ શક્યું નહીં.",
    ("gu", "dindi.serverNotSet"): "સર્વરનું સરનામું હજુ સેટ થયું નથી.",
    ("gu", "dindi.serverTimeout"): "સર્વરે જવાબ આપ્યો નહીં. ફરી પ્રયાસ કરો.",
    ("gu", "dindi.notInDindi"): "આ વ્યક્તિ તમારી દિંડીમાં નથી.",
    ("gu", "dindi.serverError"): "સર્વર સાથે સંપર્ક થતો નથી. ઇન્ટરનેટ તપાસો અને ફરી પ્રયાસ કરો.",
    ("gu", "stop.alandi"): "આલંદી",
    ("gu", "stop.taradgaon"): "તરડગાવ",
    ("gu", "stop.phaltan"): "ફલટણ",
    ("gu", "stop.barad"): "બરડ",
    ("gu", "stop.pandharpur"): "પંઢરપુર",

    # Kannada
    ("kn", "kmToGo"): "ಕಿ.ಮೀ. ಬಾಕಿ",
    ("kn", "close"): "ಮುಚ್ಚಿ",
    ("kn", "cancel"): "ರದ್ದುಮಾಡಿ",
    ("kn", "pause"): "ವಿರಾಮಗೊಳಿಸಿ",
    ("kn", "stop"): "ನಿಲ್ಲಿಸಿ",
    ("kn", "setup.chooseLanguage"): "ನಿಮ್ಮ ಭಾಷೆ ಆಯ್ಕೆ ಮಾಡಿ",
    ("kn", "setup.choosePilgrimage"): "ನಿಮ್ಮ ತೀರ್ಥಯಾತ್ರೆ ಆರಿಸಿ",
    ("kn", "setup.startWalking"): "ನಡೆಯಲು ಪ್ರಾರಂಭಿಸಿ",
    ("kn", "setup.choosePilgrimageFirst"): "ಮೊದಲು ತೀರ್ಥಯಾತ್ರೆ ಆರಿಸಿ",
    ("kn", "setup.back"): "ಹಿಂದೆ",
    ("kn", "map.checkingSteps"): "ನಿಮ್ಮ ಹೆಜ್ಜೆಗಳನ್ನು ಎಣಿಸಲಾಗುತ್ತಿದೆ…",
    ("kn", "map.allowStepsSettings"): "ಸೆಟ್ಟಿಂಗ್ಸ್ನಲ್ಲಿ ಹೆಜ್ಜೆ ಎಣಿಕೆಗೆ ಅನುಮತಿ ನೀಡಿ",
    ("kn", "map.stepsUnavailable"): "ಈ ಫೋನಿನಲ್ಲಿ ಹೆಜ್ಜೆ ಎಣಿಕೆ ಲಭ್ಯವಿಲ್ಲ",
    ("kn", "map.demoWalk"): "ಡೆಮೊ: ಮುಂದೆ ನಡೆಯಿರಿ",
    ("kn", "stories.heading"): "ಕಥೆಗಳು ಮತ್ತು ಮುದ್ರೆಗಳು",
    ("kn", "stories.note"): "ಕಥೆಯ ಪಠ್ಯ ಮತ್ತು ಆಡಿಯೋ ಮರಾಠಿಯಲ್ಲಿದೆ.",
    ("kn", "dindi.heading"): "ನಮ್ಮ ದಿಂಡಿ",
    ("kn", "dindi.inYourDindi"): "ನಿಮ್ಮ ದಿಂಡಿಯಲ್ಲಿ",
    ("kn", "dindi.emptyHint"): "ಇನ್ನು ಯಾರೂ ಇಲ್ಲ. 'ಕುಟುಂಬ ಮತ್ತು ಸ್ನೇಹಿತರನ್ನು ಸೇರಿಸಿ' ಒತ್ತಿ, ವಾಟ್ಸಾಪ್ನಲ್ಲಿ ಲಿಂಕ್ ಕಳುಹಿಸಿ, ಅವರು ನಿಮ್ಮ ದಿಂಡಿಗೆ ಸೇರುತ್ತಾರೆ.",
    ("kn", "dindi.joinTitle"): "ದಿಂಡಿಗೆ ಸೇರಿ",
    ("kn", "dindi.invitedYou"): "#NAME# ನಿಮ್ಮನ್ನು ತಮ್ಮ ದಿಂಡಿಗೆ ಆಹ್ವಾನಿಸಿದ್ದಾರೆ.",
    ("kn", "dindi.nameHint"): "ದಿಂಡಿಯಲ್ಲಿ ಜನರು ನಿಮ್ಮನ್ನು ಈ ಹೆಸರಿನಿಂದ ನೋಡುತ್ತಾರೆ.",
    ("kn", "dindi.sendCheer"): "ಧ್ವನಿಯಲ್ಲಿ ಪ್ರೋತ್ಸಾಹ ಕಳುಹಿಸಿ",
    ("kn", "dindi.willHearVoice"): "#NAME# ನಿಮ್ಮ ಧ್ವನಿಯನ್ನು ಕೇಳುತ್ತಾರೆ.",
    ("kn", "dindi.record"): "ಧ್ವನಿ ರೆಕಾರ್ಡ್ ಮಾಡಿ",
    ("kn", "dindi.send"): "ಕಳುಹಿಸಿ",
    ("kn", "dindi.sending"): "ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…",
    ("kn", "dindi.recordAgain"): "ಮತ್ತೆ ರೆಕಾರ್ಡ್ ಮಾಡಿ",
    ("kn", "dindi.inviteMessage"): "ವಾರೀ ವಾಕ್ನಲ್ಲಿ ನನ್ನ ದಿಂಡಿಗೆ ಸೇರಿ: %LINK%",
    ("kn", "dindi.nowInSameDindi"): "ನೀವು ಮತ್ತು #NAME# ಈಗ ಒಂದೇ ದಿಂಡಿಯಲ್ಲಿ ಇದ್ದೀರಿ!",
    ("kn", "dindi.cheerSentTo"): "#NAME# ಗೆ ಪ್ರೋತ್ಸಾಹ ಕಳುಹಿಸಲಾಗಿದೆ!",
    ("kn", "setup.alandiToPandharpur"): "ಅಲಂದಿಯಿಂದ ಪಂಢರಪುರಕ್ಕೆ",
    ("kn", "setup.wariStarted"): "ನಿಮ್ಮ ಪಂಢರಪುರ ವಾರಿ ಪ್ರಾರಂಭವಾಗಿದೆ.",
    ("kn", "stop.saswad"): "ಸಾಸವಾಡ",
    ("kn", "stop.taradgaon"): "ತರಡಗಾವ",
    ("kn", "stop.barad"): "ಬರಡ",

    # Malayalam
    ("ml", "km"): "കി.മീ.",
    ("ml", "kmToGo"): "കി.മീ. ബാക്കി",
    ("ml", "close"): "അടയ്ക്കുക",
    ("ml", "pause"): "താൽക്കാലികമായി നിർത്തുക",
    ("ml", "setup.chooseLanguage"): "ഭാഷ തിരഞ്ഞെടുക്കുക",
    ("ml", "setup.choosePilgrimage"): "തീർത്ഥാടനം തിരഞ്ഞെടുക്കുക",
    ("ml", "setup.back"): "തിരികെ",
    ("ml", "setup.wariStarted"): "നിങ്ങളുടെ പന്ധർപൂർ വാരി ആരംഭിച്ചു.",
    ("ml", "map.allowSteps"): "ആപ്പിനെ നിങ്ങളുടെ ചുവടുകൾ എണ്ണാൻ അനുവദിക്കുക",
    ("ml", "map.demoWalk"): "ഡെമോ: മുന്നോട്ട് നടക്കുക",
    ("ml", "dindi.heading"): "ഞങ്ങളുടെ ദണ്ഡി",
    ("ml", "dindi.inYourDindi"): "നിങ്ങളുടെ ദണ്ഡിയിൽ",
    ("ml", "dindi.new"): "പുതിയത്",
    ("ml", "dindi.emptyHint"): "ഇതുവരെ ആരും ഇല്ല. 'കുടുംബാംഗങ്ങളെയും സുഹൃത്തുക്കളെയും ചേർക്കുക' ടാപ്പ് ചെയ്യുക, വാട്സ്ആപ്പിൽ ലിങ്ക് അയയ്ക്കുക, അവർ നിങ്ങളുടെ ദണ്ഡിയിൽ ചേരും.",
    ("ml", "dindi.joinTitle"): "ദണ്ഡിയിൽ ചേരുക",
    ("ml", "dindi.invitedYou"): "#NAME# താങ്കളെ തന്റെ ദണ്ഡിയിൽ ക്ഷണിച്ചു.",
    ("ml", "dindi.nameHint"): "ദണ്ഡിയിലുള്ളവർ താങ്കളെ ഈ പേരിൽ കാണും.",
    ("ml", "dindi.sendCheer"): "ശബ്ദത്തിൽ പ്രോത്സാഹനം അയയ്ക്കുക",
    ("ml", "dindi.record"): "ശബ്ദം റെക്കോർഡ് ചെയ്യുക",
    ("ml", "dindi.send"): "അയയ്ക്കുക",
    ("ml", "dindi.sending"): "അയയ്ക്കുന്നു…",
    ("ml", "dindi.recordAgain"): "വീണ്ടും റെക്കോർഡ് ചെയ്യുക",
    ("ml", "dindi.inviteMessage"): "വാരി വാക്കിൽ എന്റെ ദണ്ഡിയിൽ ചേരുക: %LINK%",
    ("ml", "dindi.ownLink"): "ഇത് നിങ്ങളുടെ സ്വന്തം ക്ഷണ ലിങ്ക് ആണ്.",
    ("ml", "dindi.nowInSameDindi"): "താങ്കളും #NAME# ഉം ഇപ്പോൾ ഒരേ ദണ്ഡിയിലാണ്!",
    ("ml", "dindi.cheerSentTo"): "#NAME# ന് പ്രോത്സാഹനം അയച്ചു!",
    ("ml", "dindi.micPermission"): "മൈക്രോഫോൺ അനുമതി നൽകുക.",
    ("ml", "dindi.serverTimeout"): "സെർവർ പ്രതികരിച്ചില്ല. വീണ്ടും ശ്രമിക്കുക.",
    ("ml", "dindi.notInDindi"): "ഈ വ്യക്തി നിങ്ങളുടെ ദണ്ഡിയിൽ ഇല്ല.",
    ("ml", "dindi.serverError"): "സെർവറിലേക്ക് എത്താനായില്ല. ഇന്റർനെറ്റ് പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കുക.",
    ("ml", "stop.saswad"): "സാസവാഡ്",
    ("ml", "stop.phaltan"): "ഫൽട്ടൺ",
    ("ml", "stop.barad"): "ബരഡ്",
    ("ml", "stop.pandharpur"): "പന്ധർപൂർ",

    # Odia
    ("od", "km"): "କିମି",
    ("od", "kmToGo"): "କିମି ବାକି",
    ("od", "close"): "ବନ୍ଦ କରନ୍ତୁ",
    ("od", "cancel"): "ବାତିଲ କରନ୍ତୁ",
    ("od", "listen"): "ଶୁଣନ୍ତୁ",
    ("od", "pause"): "ସ୍ଥଗିତ ରଖନ୍ତୁ",
    ("od", "stop"): "ବନ୍ଦ କରନ୍ତୁ",
    ("od", "setup.chooseLanguage"): "ଆପଣଙ୍କ ଭାଷା ବାଛନ୍ତୁ",
    ("od", "setup.choosePilgrimage"): "ତୀର୍ଥଯାତ୍ରା ବାଛନ୍ତୁ",
    ("od", "setup.startWalking"): "ଚାଲିବା ଆରମ୍ଭ କରନ୍ତୁ",
    ("od", "setup.choosePilgrimageFirst"): "ପ୍ରଥମେ ତୀର୍ଥଯାତ୍ରା ବାଛନ୍ତୁ",
    ("od", "setup.letsGo"): "ଚାଲନ୍ତୁ!",
    ("od", "setup.wariStarted"): "ଆପଣଙ୍କର ପନ୍ଧରପୁର ୱାରୀ ଆରମ୍ଭ ହୋଇଗଲା।",
    ("od", "map.stepsToday"): "ଆଜିର ପାଦ",
    ("od", "map.checkingSteps"): "ଆପଣଙ୍କ ପାଦ ଗଣନା କରାଯାଉଛି…",
    ("od", "map.allowSteps"): "ଆପ୍‌କୁ ଆପଣଙ୍କ ପାଦ ଗଣିବାକୁ ଦିଅନ୍ତୁ",
    ("od", "map.allowStepsSettings"): "ସେଟିଂସ୍‌ରେ ପାଦ ଗଣନାର ଅନୁମତି ଦିଅନ୍ତୁ",
    ("od", "map.stepsUnavailable"): "ଏହି ଫୋନ୍‌ରେ ପାଦ ଗଣନା ଉପଲବ୍ଧ ନାହିଁ",
    ("od", "map.demoWalk"): "ଡେମୋ: ଆଗକୁ ଚାଲନ୍ତୁ",
    ("od", "stories.heading"): "କାହାଣୀ ଏବଂ ମୋହର",
    ("od", "dindi.heading"): "ଆମର ଦିଣ୍ଡି",
    ("od", "dindi.inYourDindi"): "ଆପଣଙ୍କ ଦିଣ୍ଡିରେ",
    ("od", "dindi.hearCheer"): "ଉତ୍ସାହ ଶୁଣନ୍ତୁ",
    ("od", "dindi.cheerSent"): "ଆପଣଙ୍କ ଉତ୍ସାହ ପଠାଯାଇଛି",
    ("od", "dindi.emptyHint"): "ଏପର୍ଯ୍ୟନ୍ତ କେହି ନାହାନ୍ତି। 'ପରିବାର ଏବଂ ବନ୍ଧୁମାନଙ୍କୁ ଯୋଡ଼ନ୍ତୁ' ଟ୍ୟାପ୍ କରନ୍ତୁ, ହ୍ଵାଟ୍ସଆପ୍‌ରେ ଲିଙ୍କ୍ ପଠାନ୍ତୁ, ସେମାନେ ଆପଣଙ୍କ ଦିଣ୍ଡିରେ ଯୋଡ଼ି ହେବେ।",
    ("od", "dindi.joinTitle"): "ଦିଣ୍ଡିରେ ଯୋଗ ଦିଅନ୍ତୁ",
    ("od", "dindi.invitedYou"): "#NAME# ଆପଣଙ୍କୁ ନିଜ ଦିଣ୍ଡିରେ ନିମନ୍ତ୍ରଣ କରିଛନ୍ତି।",
    ("od", "dindi.nameHint"): "ଦିଣ୍ଡିର ଲୋକମାନେ ଆପଣଙ୍କୁ ଏହି ନାମରେ ଦେଖିବେ।",
    ("od", "dindi.join"): "ଯୋଗ ଦିଅନ୍ତୁ",
    ("od", "dindi.notNow"): "ବର୍ତ୍ତମାନ ନୁହେଁ",
    ("od", "dindi.next"): "ପରବର୍ତ୍ତୀ",
    ("od", "dindi.sendCheer"): "ସ୍ୱରରେ ଉତ୍ସାହ ପଠାନ୍ତୁ",
    ("od", "dindi.willHearVoice"): "#NAME# ଆପଣଙ୍କ ସ୍ୱର ଶୁଣିବେ।",
    ("od", "dindi.record"): "ସ୍ୱର ରେକର୍ଡ କରନ୍ତୁ",
    ("od", "dindi.recordHint"): "ଟ୍ୟାପ୍ କରନ୍ତୁ ଏବଂ ୧୫ ସେକେଣ୍ଡ ପର୍ଯ୍ୟନ୍ତ କୁହନ୍ତୁ।",
    ("od", "dindi.send"): "ପଠାନ୍ତୁ",
    ("od", "dindi.sending"): "ପଠାଯାଉଛି…",
    ("od", "dindi.recordAgain"): "ପୁଣି ରେକର୍ଡ କରନ୍ତୁ",
    ("od", "dindi.inviteMessage"): "ୱାରୀ ୱାକ୍‌ରେ ମୋ ଦିଣ୍ଡିରେ ଯୋଗ ଦିଅନ୍ତୁ: %LINK%",
    ("od", "dindi.ownLink"): "ଏହା ଆପଣଙ୍କ ନିଜର ନିମନ୍ତ୍ରଣ ଲିଙ୍କ୍।",
    ("od", "dindi.nowInSameDindi"): "ଆପଣ ଏବଂ #NAME# ବର୍ତ୍ତମାନ ଏକ ଦିଣ୍ଡିରେ ଅଛନ୍ତି!",
    ("od", "dindi.cheerSentTo"): "#NAME# ଙ୍କୁ ଉତ୍ସାହ ପଠାଯାଇଛି!",
    ("od", "dindi.micPermission"): "ଦୟାକରି ମାଇକ୍ରୋଫୋନ୍ ଅନୁମତି ଦିଅନ୍ତୁ।",
    ("od", "dindi.recordStartFailed"): "ରେକର୍ଡିଂ ଆରମ୍ଭ ହୋଇପାରିଲା ନାହିଁ।",
    ("od", "dindi.recordNotSaved"): "ରେକର୍ଡିଂ ସେଭ୍ ହୋଇନାହିଁ।",
    ("od", "dindi.recordStopFailed"): "ରେକର୍ଡିଂ ବନ୍ଦ ହୋଇପାରିଲା ନାହିଁ।",
    ("od", "dindi.serverNotSet"): "ସର୍ଭର ଠିକଣା ଏପର୍ଯ୍ୟନ୍ତ ସେଟ୍ ହୋଇନାହିଁ।",
    ("od", "dindi.serverTimeout"): "ସର୍ଭର ଉତ୍ତର ଦେଲା ନାହିଁ। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।",
    ("od", "dindi.notInDindi"): "ଏହି ବ୍ୟକ୍ତି ଆପଣଙ୍କ ଦିଣ୍ଡିରେ ନାହାନ୍ତି।",
    ("od", "dindi.serverError"): "ସର୍ଭର ସହ ସଂଯୋଗ ହେଉନାହିଁ। ଇଣ୍ଟରନେଟ୍ ଯାଞ୍ଚ କରି ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।",
    ("od", "stop.alandi"): "ଆଲନ୍ଦୀ",
    ("od", "stop.saswad"): "ସାସୱାଡ",
    ("od", "stop.pandharpur"): "ପନ୍ଧରପୁର",

    # Punjabi
    ("pa", "km"): "ਕਿਮੀ",
    ("pa", "kmToGo"): "ਕਿਮੀ ਬਾਕੀ",
    ("pa", "close"): "ਬੰਦ ਕਰੋ",
    ("pa", "cancel"): "ਰੱਦ ਕਰੋ",
    ("pa", "pause"): "ਰੋਕੋ",
    ("pa", "stop"): "ਰੋਕੋ",
    ("pa", "setup.chooseLanguage"): "ਆਪਣੀ ਭਾਸ਼ਾ ਚੁਣੋ",
    ("pa", "setup.choosePilgrimage"): "ਆਪਣੀ ਤੀਰਥ ਯਾਤਰਾ ਚੁਣੋ",
    ("pa", "setup.startWalking"): "ਚੱਲਣਾ ਸ਼ੁਰੂ ਕਰੋ",
    ("pa", "setup.choosePilgrimageFirst"): "ਪਹਿਲਾਂ ਤੀਰਥ ਯਾਤਰਾ ਚੁਣੋ",
    ("pa", "setup.letsGo"): "ਚਲੋ!",
    ("pa", "setup.back"): "ਪਿੱਛੇ",
    ("pa", "setup.wariStarted"): "ਤੁਹਾਡੀ ਪੰਧਰਪੁਰ ਵਾਰੀ ਸ਼ੁਰੂ ਹੋ ਗਈ ਹੈ।",
    ("pa", "map.wariComplete"): "ਵਾਰੀ ਪੂਰੀ ਹੋ ਗਈ!",
    ("pa", "map.demoWalk"): "ਡੈਮੋ: ਅੱਗੇ ਚੱਲੋ",
    ("pa", "stories.heading"): "ਕਹਾਣੀਆਂ ਅਤੇ ਮੋਹਰਾਂ",
    ("pa", "dindi.heading"): "ਸਾਡੀ ਡਿੰਡੀ",
    ("pa", "dindi.walkedTogether"): "ਅਸੀਂ ਇਕੱਠੇ ਚੱਲੇ",
    ("pa", "dindi.addPeople"): "ਪਰਿਵਾਰ ਅਤੇ ਦੋਸਤਾਂ ਨੂੰ ਸ਼ਾਮਲ ਕਰੋ",
    ("pa", "dindi.inYourDindi"): "ਤੁਹਾਡੀ ਡਿੰਡੀ ਵਿੱਚ",
    ("pa", "dindi.cheerSent"): "ਤੁਹਾਡਾ ਉਤਸ਼ਾਹ ਭੇਜ ਦਿੱਤਾ ਗਿਆ ਹੈ",
    ("pa", "dindi.emptyHint"): "ਅਜੇ ਕੋਈ ਨਹੀਂ। 'ਪਰਿਵਾਰ ਅਤੇ ਦੋਸਤਾਂ ਨੂੰ ਸ਼ਾਮਲ ਕਰੋ' 'ਤੇ ਟੈਪ ਕਰੋ, ਵਟਸਐਪ 'ਤੇ ਲਿੰਕ ਭੇਜੋ, ਉਹ ਤੁਹਾਡੀ ਡਿੰਡੀ ਵਿੱਚ ਸ਼ਾਮਲ ਹੋ ਜਾਣਗੇ।",
    ("pa", "dindi.joinTitle"): "ਡਿੰਡੀ ਵਿੱਚ ਸ਼ਾਮਲ ਹੋਵੋ",
    ("pa", "dindi.invitedYou"): "#NAME# ਨੇ ਤੁਹਾਨੂੰ ਆਪਣੀ ਡਿੰਡੀ ਵਿੱਚ ਸੱਦਾ ਦਿੱਤਾ ਹੈ।",
    ("pa", "dindi.nameHint"): "ਡਿੰਡੀ ਵਿੱਚ ਲੋਕ ਤੁਹਾਨੂੰ ਇਸ ਨਾਮ ਨਾਲ ਦੇਖਣਗੇ।",
    ("pa", "dindi.join"): "ਸ਼ਾਮਲ ਹੋਵੋ",
    ("pa", "dindi.notNow"): "ਹੁਣ ਨਹੀਂ",
    ("pa", "dindi.next"): "ਅੱਗੇ",
    ("pa", "dindi.sendCheer"): "ਆਵਾਜ਼ ਵਿੱਚ ਹੌਸਲਾ ਭੇਜੋ",
    ("pa", "dindi.willHearVoice"): "#NAME# ਤੁਹਾਡੀ ਆਵਾਜ਼ ਸੁਣੇਗਾ।",
    ("pa", "dindi.record"): "ਆਵਾਜ਼ ਰਿਕਾਰਡ ਕਰੋ",
    ("pa", "dindi.send"): "ਭੇਜੋ",
    ("pa", "dindi.sending"): "ਭੇਜਿਆ ਜਾ ਰਿਹਾ ਹੈ…",
    ("pa", "dindi.recordAgain"): "ਦੁਬਾਰਾ ਰਿਕਾਰਡ ਕਰੋ",
    ("pa", "dindi.inviteMessage"): "ਵਾਰੀ ਵਾਕ 'ਤੇ ਮੇਰੀ ਡਿੰਡੀ ਵਿੱਚ ਸ਼ਾਮਲ ਹੋਵੋ: %LINK%",
    ("pa", "dindi.nowInSameDindi"): "ਤੁਸੀਂ ਅਤੇ #NAME# ਹੁਣ ਇੱਕੋ ਡਿੰਡੀ ਵਿੱਚ ਹੋ!",
    ("pa", "dindi.cheerSentTo"): "#NAME# ਨੂੰ ਹੌਸਲਾ ਭੇਜਿਆ ਗਿਆ!",
    ("pa", "dindi.recordStopFailed"): "ਰਿਕਾਰਡਿੰਗ ਰੋਕੀ ਨਹੀਂ ਜਾ ਸਕੀ।",
    ("pa", "dindi.serverNotSet"): "ਸਰਵਰ ਦਾ ਪਤਾ ਅਜੇ ਸੈੱਟ ਨਹੀਂ ਹੋਇਆ।",
    ("pa", "dindi.notInDindi"): "ਇਹ ਵਿਅਕਤੀ ਤੁਹਾਡੀ ਡਿੰਡੀ ਵਿੱਚ ਨਹੀਂ ਹੈ।",
    ("pa", "stop.alandi"): "ਆਲੰਦੀ",
    ("pa", "stop.taradgaon"): "ਤਰਡਗਾਵ",
    ("pa", "stop.phaltan"): "ਫਲਟਣ",
    ("pa", "stop.barad"): "ਬਰੜ",
    ("pa", "stop.malshiras"): "ਮਾਲਸ਼ੀਰਸ",
    ("pa", "stop.pandharpur"): "ਪੰਧਰਪੁਰ",

    # Tamil
    ("ta", "kmToGo"): "கி.மீ மீதம்",
    ("ta", "close"): "மூடு",
    ("ta", "cancel"): "ரத்து செய்",
    ("ta", "pause"): "இடைநிறுத்து",
    ("ta", "setup.chooseLanguage"): "உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்",
    ("ta", "setup.choosePilgrimage"): "உங்கள் யாத்திரையைத் தேர்ந்தெடுக்கவும்",
    ("ta", "setup.choosePilgrimageFirst"): "யாத்திரையைத் தேர்ந்தெடுக்கவும்",
    ("ta", "setup.back"): "பின்னால்",
    ("ta", "setup.wariStarted"): "உங்கள் பந்தார்பூர் வாரி தொடங்கியது.",
    ("ta", "map.stepsToday"): "இன்றைய படிகள்",
    ("ta", "map.checkingSteps"): "உங்கள் படிகளை எண்ணுகிறது…",
    ("ta", "map.allowSteps"): "ஆப்பை உங்கள் படிகளை எண்ண அனுமதிக்கவும்",
    ("ta", "map.demoWalk"): "டெமோ: முன்னால் நடக்கவும்",
    ("ta", "map.stepsUnavailable"): "இந்த போனில் படி எண்ணிக்கை கிடைக்கவில்லை",
    ("ta", "stories.heading"): "கதைகள் மற்றும் முத்திரைகள்",
    ("ta", "stories.note"): "கதை உரை மற்றும் ஒலி மராத்தியில் உள்ளன.",
    ("ta", "dindi.heading"): "எங்கள் திண்டி",
    ("ta", "dindi.walkedTogether"): "நாங்கள் ஒன்றாகச் சென்றோம்",
    ("ta", "dindi.addPeople"): "குடும்பத்தினரையும் நண்பர்களையும் சேர்க்கவும்",
    ("ta", "dindi.inYourDindi"): "உங்கள் திண்டியில்",
    ("ta", "dindi.hearCheer"): "ஊக்கத்தைக் கேளுங்கள்",
    ("ta", "dindi.new"): "புதியது",
    ("ta", "dindi.reply"): "குரலில் பதிலளிக்கவும்",
    ("ta", "dindi.cheerSent"): "உங்கள் ஊக்கம் அனுப்பப்பட்டது",
    ("ta", "dindi.emptyHint"): "இன்னும் யாரும் இல்லை. 'குடும்பத்தினரையும் நண்பர்களையும் சேர்க்கவும்' என்பதைத் தட்டவும், வாட்ஸ்அப்பில் இணைப்பை அனுப்பவும், அவர்கள் உங்கள் திண்டியில் சேர்வார்கள்.",
    ("ta", "dindi.joinTitle"): "திண்டியில் இணையுங்கள்",
    ("ta", "dindi.invitedYou"): "#NAME# உங்களைத் தன் திண்டியில் அழைக்கிறார்.",
    ("ta", "dindi.nameHint"): "திண்டியில் உள்ளவர்கள் உங்களை இந்தப் பெயரில் பார்ப்பார்கள்.",
    ("ta", "dindi.join"): "இணையுங்கள்",
    ("ta", "dindi.notNow"): "இப்போது இல்லை",
    ("ta", "dindi.next"): "அடுத்து",
    ("ta", "dindi.sendCheer"): "குரலில் ஊக்கம் அனுப்புங்கள்",
    ("ta", "dindi.willHearVoice"): "#NAME# உங்கள் குரலைக் கேட்பார்.",
    ("ta", "dindi.record"): "குரலைப் பதிவு செய்யுங்கள்",
    ("ta", "dindi.send"): "அனுப்பு",
    ("ta", "dindi.sending"): "அனுப்புகிறது…",
    ("ta", "dindi.recordAgain"): "மீண்டும் பதிவு செய்யுங்கள்",
    ("ta", "dindi.inviteMessage"): "வாரீ வாக்கில் எனது திண்டியில் இணையுங்கள்: %LINK%",
    ("ta", "dindi.nowInSameDindi"): "நீங்களும் #NAME# உம் இப்போது ஒரே திண்டியில் இருக்கிறீர்கள்!",
    ("ta", "dindi.cheerSentTo"): "#NAME#-க்கு ஊக்கம் அனுப்பப்பட்டது!",
    ("ta", "stop.jejuri"): "ஜேஜுரி",
    ("ta", "stop.taradgaon"): "தரட்காவ்",
    ("ta", "stop.phaltan"): "ஃபல்தான்",
    ("ta", "stop.barad"): "பரட்",
    ("ta", "stop.natepute"): "நாதேபுடே",
    ("ta", "stop.bhandishegaon"): "பண்டிஷேகாவ்",
    ("ta", "stop.velapur"): "வேளாபூர்",
    ("ta", "stop.wakhari"): "வாக்கரி",
    ("ta", "stop.pandharpur"): "பந்தார்பூர்",
    ("ta", "stories.listenMarathi"): "மராத்தியில் கேளுங்கள்",
    ("ta", "stories.dubLimit"): "இப்போதைக்கு டப்பிங் வரம்பு எட்டப்பட்டுள்ளது.",

    # Telugu
    ("te", "kmToGo"): "కి.మీ. మిగిలి ఉన్నాయి",
    ("te", "close"): "మూసివేయండి",
    ("te", "cancel"): "రద్దు చేయండి",
    ("te", "pleaseWait"): "దయచేసి వేచి ఉండండి…",
    ("te", "pause"): "విరామించండి",
    ("te", "stop"): "ఆపండి",
    ("te", "setup.greeting"): "రామ కృష్ణ హరి!",
    ("te", "setup.chooseLanguage"): "మీ భాషను ఎంచుకోండి",
    ("te", "setup.choosePilgrimage"): "మీ తీర్థయాత్రను ఎంచుకోండి",
    ("te", "setup.back"): "వెనుకకు",
    ("te", "setup.wariStarted"): "మీ పంధర్‌పూర్ వారీ ప్రారంభమైంది.",
    ("te", "map.wariComplete"): "వారీ పూర్తయింది!",
    ("te", "map.checkingSteps"): "మీ అడుగులను లెక్కిస్తోంది…",
    ("te", "map.allowSteps"): "యాప్‌ను మీ అడుగులు లెక్కించనివ్వండి",
    ("te", "map.allowStepsSettings"): "సెట్టింగ్‌లలో అడుగుల లెక్కింపును అనుమతించండి",
    ("te", "map.stepsUnavailable"): "ఈ ఫోన్‌లో అడుగుల లెక్కింపు అందుబాటులో లేదు",
    ("te", "map.demoWalk"): "డెమో: ముందుకు నడవండి",
    ("te", "stories.heading"): "కథలు మరియు ముద్రలు",
    ("te", "stories.note"): "కథ పాఠ్యం మరియు ఆడియో మరాఠీలో ఉన్నాయి.",
    ("te", "dindi.heading"): "మా దిండి",
    ("te", "dindi.walkedTogether"): "మేము కలిసి నడిచాము",
    ("te", "dindi.addPeople"): "కుటుంబ సభ్యులు మరియు స్నేహితులను జోడించండి",
    ("te", "dindi.inYourDindi"): "మీ దిండిలో",
    ("te", "dindi.hearCheer"): "ప్రోత్సాహం వినండి",
    ("te", "dindi.new"): "కొత్త",
    ("te", "dindi.reply"): "వాయిస్‌లో ప్రత్యుత్తరం ఇవ్వండి",
    ("te", "dindi.cheerSent"): "మీ ప్రోత్సాహం పంపబడింది",
    ("te", "dindi.emptyHint"): "ఇంకా ఎవరూ లేరు. 'కుటుంబ సభ్యులు మరియు స్నేహితులను జోడించండి' నొక్కండి, వాట్సాప్‌లో లింక్ పంపండి, వారు మీ దిండిలో చేరతారు.",
    ("te", "dindi.joinTitle"): "దిండిలో చేరండి",
    ("te", "dindi.invitedYou"): "#NAME# మిమ్మల్ని తమ దిండికి ఆహ్వానించారు.",
    ("te", "dindi.nameHint"): "దిండిలోని వ్యక్తులు మిమ్మల్ని ఈ పేరుతో చూస్తారు.",
    ("te", "dindi.join"): "చేరండి",
    ("te", "dindi.notNow"): "ఇప్పుడు కాదు",
    ("te", "dindi.next"): "తదుపరి",
    ("te", "dindi.sendCheer"): "వాయిస్‌లో ప్రోత్సాహం పంపండి",
    ("te", "dindi.willHearVoice"): "#NAME# మీ స్వరాన్ని వింటారు.",
    ("te", "dindi.record"): "వాయిస్ రికార్డ్ చేయండి",
    ("te", "dindi.send"): "పంపండి",
    ("te", "dindi.sending"): "పంపుతోంది…",
    ("te", "dindi.recordAgain"): "మళ్ళీ రికార్డ్ చేయండి",
    ("te", "dindi.inviteMessage"): "వారి వాక్‌లో నా దిండికి చేరండి: %LINK%",
    ("te", "dindi.nowInSameDindi"): "మీరు మరియు #NAME# ఇప్పుడు ఒకే దిండిలో ఉన్నారు!",
    ("te", "dindi.cheerSentTo"): "#NAME#-కి ప్రోత్సాహం పంపబడింది!",
    ("te", "dindi.micPermission"): "దయచేసి మైక్రోఫోన్ అనుమతి ఇవ్వండి.",
    ("te", "dindi.notInDindi"): "ఈ వ్యక్తి మీ దిండిలో లేరు.",
    ("te", "stop.taradgaon"): "తరడ్‌గావ్",
    ("te", "stop.barad"): "బరడ్",
    ("te", "stop.malshiras"): "మలశిరస్",
    ("te", "stop.bhandishegaon"): "భండిషేగావ్",
    ("te", "stop.pandharpur"): "పంధర్‌పూర్",
    # Kedarnath / recap fixes
    ("kn", "setup.greetingKedarnath"): "ಹರ ಹರ ಮಹಾದೇವ!",
    ("pa", "setup.greetingKedarnath"): "ਹਰ ਹਰ ਮਹਾਦੇਵ!",
    ("ta", "setup.greetingKedarnath"): "ஹர ஹர மகாதேவ்!",
    ("te", "setup.greetingKedarnath"): "హర హర మహాదేవ్!",
    ("gu", "about.changeYatra"): "યાત્રા બદલો",
    ("ml", "about.changeYatra"): "യാത്ര മാറ്റുക",
    ("pa", "about.changeYatra"): "ਯਾਤਰਾ ਬਦਲੋ",
    ("te", "about.changeYatra"): "యాత్ర మార్చండి",
    ("hi", "recap.stamps"): "मिले हुए शिक्के",
    ("gu", "recap.stamps"): "મેળવેલા સ્ટેમ્પ",
    ("kn", "recap.stamps"): "ಸಂಗ್ರಹಿಸಿದ ಮುದ್ರೆಗಳು",
    ("ml", "recap.stamps"): "ശേഖരിച്ച മുദ്രകൾ",
    ("ta", "recap.stamps"): "சேகரித்த முத்திரைகள்",
    ("bn", "recap.steps"): "হাঁটা পদক্ষেপ",
    ("gu", "recap.steps"): "ચાલેલા પગલાં",
    ("ta", "recap.steps"): "நடந்த படிகள்",
    ("te", "recap.steps"): "నడిచిన అడుగులు",
    ("ta", "recap.distance"): "பயணித்த தூரம்",
    ("ta", "recap.reached"): "நீங்கள் #NAME#-ஐ அடைந்தீர்கள்",
    ("ta", "stories.allStories"): "அனைத்து கதைகள்",
    ("ta", "stop.rishikesh"): "ரிஷிகேஷ்",
    ("ta", "stop.ukhimath"): "உகிமத்",
    ("ta", "stop.guptkashi"): "குப்தகாசி",
    ("kn", "stop.haridwar"): "ಹರಿದ್ವಾರ",
    ("bn", "stop.guptkashi"): "গুপ্তকাশী",
    ("ml", "stop.guptkashi"): "ഗുപ്തകാശി",
    ("te", "stop.guptkashi"): "గుప్తకాశి",
    ("hi", "recap.reset"): "रीसेट करें",
    ("bn", "recap.reset"): "রিসেট",
    ("hi", "recap.openDindi"): "$DINDI$ खोलें",
    ("bn", "recap.openDindi"): "$DINDI$ খুলুন",
    ("od", "recap.openDindi"): "$DINDI$ ଖୋଲନ୍ତୁ",
    ("pa", "recap.openDindi"): "$DINDI$ ਖੋਲ੍ਹੋ",
    ("hi", "about.changeYatraHint"): "दूसरी तीर्थयात्रा चुनें",
    ("bn", "about.changeYatraHint"): "অন্য তীর্থযাত্রা বেছে নিন",
    ("gu", "about.changeYatraHint"): "બીજી તીર્થયાત્રા પસંદ કરો",
    ("ml", "about.changeYatraHint"): "മറ്റൊരു തീർത്ഥാടനം തിരഞ്ഞെടുക്കുക",
    ("od", "about.changeYatraHint"): "ଅନ୍ୟ ଏକ ତୀର୍ଥଯାତ୍ରା ବାଛନ୍ତୁ",
    ("pa", "about.changeYatraHint"): "ਕੋਈ ਹੋਰ ਤੀਰਥ ਯਾਤਰਾ ਚੁਣੋ",
    ("ta", "about.changeYatraHint"): "வேறொரு புனித யாத்திரையைத் தேர்ந்தெடுக்கவும்",
    ("te", "about.changeYatraHint"): "వేరే తీర్థయాత్రను ఎంచుకోండి",
    ("hi", "map.nextPlace"): "अगला पड़ाव: #NAME#",
    ("bn", "map.nextPlace"): "পরবর্তী গন্তব্য: #NAME#",
    ("gu", "map.nextPlace"): "આગળનો સ્ટોપ: #NAME#",
    ("od", "map.nextPlace"): "ପରବର୍ତ୍ତୀ ଗନ୍ତବ୍ୟସ୍ଥଳ: #NAME#",
    ("hi", "recap.reached"): "आप #NAME# पर पहुँच गए",
    ("bn", "recap.reached"): "আপনি #NAME#-এ পৌঁছেছেন",
    ("od", "recap.reached"): "ଆପଣ #NAME# ପହଞ୍ଚିଛନ୍ତି",
    ("hi", "dindi.yatraComplete"): "आपकी यात्रा पूरी हो गई है! अपने $DINDI$ के साथ खुशी साझा करें।",
    ("bn", "dindi.yatraComplete"): "আপনার যাত্রা সম্পন্ন হলো! আনন্দটি আপনার $DINDI$-এর সঙ্গে ভাগ করুন।",
    ("gu", "dindi.yatraComplete"): "તમારી યાત્રા પૂર્ણ થઈ ગઈ છે. આનંદને તમારા $DINDI$ સાથે વહેંચો.",
    ("kn", "dindi.yatraComplete"): "ನಿಮ್ಮ ಯಾತ್ರೆ ಪೂರ್ಣಗೊಂಡಿದೆ. ಸಂತೋಷವನ್ನು ನಿಮ್ಮ $DINDI$ ಜೊತೆ ಹಂಚಿಕೊಳ್ಳಿ.",
    ("ml", "dindi.yatraComplete"): "താങ്കളുടെ യാത്ര പൂർത്തിയായി. ആ സന്തോഷം നിങ്ങളുടെ $DINDI$നോട് പങ്കുവയ്ക്കുക.",
    ("od", "dindi.yatraComplete"): "ଆପଣଙ୍କର ଯାତ୍ରା ସମ୍ପୂର୍ଣ୍ଣ ହୋଇଛି। ଏହି ଖୁସିକୁ ଆପଣଙ୍କ $DINDI$ ସହିତ ବାଣ୍ଟନ୍ତୁ।",
    ("pa", "dindi.yatraComplete"): "ਤੁਹਾਡੀ ਯਾਤਰਾ ਸਮਾਪਤ ਹੋ ਗਈ ਹੈ। ਖੁਸ਼ੀ ਨੂੰ ਆਪਣੇ $DINDI$ ਨਾਲ ਸਾਂਝਾ ਕਰੋ।",
    ("ta", "dindi.yatraComplete"): "உங்கள் யாத்திரை நிறைவுற்றது! உங்கள் $DINDI$ உடன் மகிழ்ச்சியை பகிர்ந்து கொள்ளுங்கள்.",
    ("te", "dindi.yatraComplete"): "మీ యాత్ర పూర్తయింది! ఆనందాన్ని మీ $DINDI$ తో పంచుకోండి.",
    ("hi", "stories.listenMarathiFallback"): "मराठी ऑडियो सुनें (डबिंग उपलब्ध नहीं)",
    ("bn", "stories.listenMarathiFallback"): "মারাঠি অডিও শুনুন (ডাবিং উপলব্ধ নয়)",
    ("gu", "stories.listenMarathiFallback"): "મરાઠી ઓડિયો ચલાવો (ડબિંગ ઉપલબ્ધ નથી)",
    ("kn", "stories.listenMarathiFallback"): "ಮರಾಠಿ ಆಡಿಯೋ ಕೇಳಿ (ಡಬ್ ಮಾಡುವುದು ಲಭ್ಯವಿಲ್ಲ)",
    ("ml", "stories.listenMarathiFallback"): "മറാത്തി ഓഡിയോ പ്ലേ ചെയ്യുക (ഡബ്ബിങ് ലഭ്യമല്ല)",
    ("pa", "stories.listenMarathiFallback"): "ਮਰਾਠੀ ਔਡੀਓ ਚਲਾਓ (ਡਬਿੰਗ ਉਪਲਬਧ ਨਹੀਂ ਹੈ)",
    ("ta", "stories.listenMarathiFallback"): "மராத்தி ஆடியோவை இயக்கு (டப்பிங் கிடைக்கவில்லை)",
    ("te", "stories.listenMarathiFallback"): "మరాఠీ ఆడియో వినండి (డబ్బింగ్ అందుబాటులో లేదు)",
    ("ta", "stories.dubFallbackNote"): "இப்போதைக்கு டப்பிங் கிடைக்கவில்லை, எனவே மராத்தி உரை மற்றும் ஆடியோ காட்டப்படுகின்றன.",
    ("te", "stories.dubFallbackNote"): "ప్రస్తుతం డబ్బింగ్ అందుబాటులో లేదు కాబట్టి, మరాఠీ టెక్స్ట్ మరియు ఆడియో చూపించబడ్డాయి.",

    # Voice assistant + check-in fixes after reviewing Mayura's output
    ("hi", "assistant.title"): "वारी सहायक",
    ("hi", "assistant.replay"): "फिर से सुनें",
    ("hi", "assistant.stop"): "रोकें",
    ("hi", "assistant.thinking"): "विचार कर रही हूँ…",
    ("hi", "assistant.listening"): "सुन रही हूँ… रोकने के लिए दबाएँ",
    ("hi", "assistant.callName"): "#NAME# को कॉल करें",
    ("hi", "assistant.editTrusted"): "बदलें",
    ("hi", "assistant.greetGood"): "मुझे खुशी है कि आपका दिन अच्छा गया! आप क्या पूछना चाहती हैं?",
    ("hi", "assistant.greetOkay"): "बताने के लिए धन्यवाद। आप अब कैसा महसूस कर रही हैं?",
    ("hi", "checkin.question"): "आज आप कैसा महसूस कर रही हैं, यह चुनें।",
    ("bn", "assistant.title"): "ওয়ারি সহায়ক",
    ("bn", "assistant.button"): "সহায়ক",
    ("bn", "assistant.assistant"): "সহায়ক",
    ("bn", "assistant.replay"): "আবার শুনুন",
    ("bn", "assistant.stop"): "থামান",
    ("bn", "assistant.listening"): "শুনছি… থামাতে ট্যাপ করুন",
    ("bn", "assistant.callName"): "#NAME#-কে কল করুন",
    ("bn", "assistant.editTrusted"): "বদলান",
    ("bn", "checkin.question"): "আজ আপনি কেমন অনুভব করছেন, তা বেছে নিন।",
    ("gu", "assistant.title"): "વારી સહાયક",
    ("gu", "assistant.replay"): "ફરી સાંભળો",
    ("gu", "assistant.stop"): "બંધ કરો",
    ("gu", "assistant.thinking"): "વિચારી રહી છું…",
    ("gu", "assistant.listening"): "સાંભળી રહી છું… રોકવા માટે ટૅપ કરો",
    ("gu", "assistant.callName"): "#NAME#ને કૉલ કરો",
    ("gu", "assistant.editTrusted"): "બદલો",
    ("gu", "assistant.addTrusted"): "વિશ્વાસુ વ્યક્તિ ઉમેરો",
    ("gu", "checkin.question"): "આજે તમે કેવું અનુભવો છો તે પસંદ કરો.",
    ("gu", "checkin.notGood"): "સારું નથી",
    ("kn", "assistant.title"): "ವಾರಿ ಸಹಾಯಕ",
    ("kn", "assistant.replay"): "ಮತ್ತೆ ಕೇಳಿ",
    ("kn", "assistant.stop"): "ನಿಲ್ಲಿಸಿ",
    ("kn", "assistant.listening"): "ಕೇಳುತ್ತಿದ್ದೇನೆ… ನಿಲ್ಲಿಸಲು ಒತ್ತಿರಿ",
    ("kn", "assistant.callName"): "#NAME# ಅವರಿಗೆ ಕರೆ ಮಾಡಿ",
    ("kn", "assistant.editTrusted"): "ಬದಲಿಸಿ",
    ("kn", "checkin.question"): "ಇಂದು ನೀವು ಹೇಗೆ ಭಾವಿಸುತ್ತಿದ್ದೀರಿ ಎಂದು ಆಯ್ಕೆ ಮಾಡಿ.",
    ("kn", "checkin.notGood"): "ಚೆನ್ನಾಗಿಲ್ಲ",
    ("ml", "assistant.title"): "വാരി സഹായി",
    ("ml", "assistant.replay"): "വീണ്ടും കേൾക്കുക",
    ("ml", "assistant.callName"): "#NAME#-നെ വിളിക്കുക",
    ("ml", "assistant.editTrusted"): "മാറ്റുക",
    ("ml", "checkin.question"): "ഇന്ന് നിങ്ങൾക്ക് എങ്ങനെ തോന്നുന്നു എന്ന് തിരഞ്ഞെടുക്കുക.",
    ("od", "assistant.title"): "ୱାରୀ ସହାୟକ",
    ("od", "assistant.replay"): "ପୁଣି ଶୁଣନ୍ତୁ",
    ("od", "assistant.callName"): "#NAME#ଙ୍କୁ କଲ୍ କରନ୍ତୁ",
    ("od", "assistant.editTrusted"): "ବଦଳାନ୍ତୁ",
    ("od", "checkin.question"): "ଆଜି ଆପଣ କେମିତି ଅନୁଭବ କରୁଛନ୍ତି ତାହା ବାଛନ୍ତୁ।",
    ("pa", "assistant.title"): "ਵਾਰੀ ਸਹਾਇਕ",
    ("pa", "assistant.replay"): "ਫਿਰ ਸੁਣੋ",
    ("pa", "assistant.callName"): "#NAME# ਨੂੰ ਕਾਲ ਕਰੋ",
    ("pa", "assistant.editTrusted"): "ਬਦਲੋ",
    ("pa", "checkin.question"): "ਅੱਜ ਤੁਸੀਂ ਕਿਵੇਂ ਮਹਿਸੂਸ ਕਰ ਰਹੇ ਹੋ, ਇਹ ਚੁਣੋ।",
    ("ta", "assistant.title"): "வாரி உதவியாளர்",
    ("ta", "assistant.replay"): "மீண்டும் கேட்க",
    ("ta", "assistant.callName"): "#NAME# அவர்களை அழைக்கவும்",
    ("ta", "assistant.editTrusted"): "மாற்று",
    ("ta", "checkin.question"): "இன்று எப்படி உணர்கிறீர்கள் என்று தேர்ந்தெடுக்கவும்.",
    ("te", "assistant.title"): "వారి సహాయకి",
    ("te", "assistant.replay"): "మళ్లీ వినండి",
    ("te", "assistant.callName"): "#NAME# గారికి కాల్ చేయండి",
    ("te", "assistant.editTrusted"): "మార్చండి",
    ("te", "checkin.question"): "ఈరోజు మీకు ఎలా అనిపిస్తోందో ఎంచుకోండి.",
    ("hi", "assistant.shortSteps"): "कदम",
    ("hi", "assistant.shortTired"): "थकान",
    ("gu", "assistant.shortTired"): "થાક",
    ("kn", "assistant.shortSteps"): "ಹೆಜ್ಜೆಗಳು",
    ("ml", "assistant.shortSteps"): "ചുവടുകൾ",
    ("pa", "assistant.shortTired"): "ਥਕਾਵਟ",
    ("ta", "assistant.shortPain"): "கால் வலி",
    ("te", "assistant.shortSteps"): "అడుగులు",
}


class RateLimiter:
    """Space out request starts so we stay under the 60 requests/minute limit."""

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


def load_cache():
    if CACHE_FILE.exists():
        try:
            return json.loads(CACHE_FILE.read_text("utf-8"))
        except (OSError, ValueError):
            return {}
    return {}


def save_cache(cache):
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=1), "utf-8")


def token_counts(text):
    return {ch: text.count(ch) for ch in TOKEN_CHARS}


def call_mayura(api_key, text, target_code):
    body = {
        "input": text,
        "source_language_code": SOURCE,
        "target_language_code": target_code,
        "model": MODEL,
        "mode": MODE,
        "speaker_gender": "Female",
        "output_script": "fully-native",
        "numerals_format": "native",
    }
    req = urllib.request.Request(
        API_URL,
        data=json.dumps(body).encode("utf-8"),
        headers={"api-subscription-key": api_key, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data["translated_text"].strip()


def call_transliterate(api_key, text, target_code):
    # Place names are given in Marathi (Devanagari) and auto-detected, because
    # Sarvam Transliteration does not support Indic-to-Indic source codes.
    body = {
        "input": text,
        "source_language_code": "auto",
        "target_language_code": target_code,
        "numerals_format": "native",
    }
    req = urllib.request.Request(
        TRANSLIT_URL,
        data=json.dumps(body).encode("utf-8"),
        headers={"api-subscription-key": api_key, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data["transliterated_text"].strip()


def translate_one(api_key, key, text, target_code):
    """Translate (or transliterate place names), retrying on rate limits and broken placeholders."""
    is_stop = key in STOP_KEYS
    last_error = None
    for attempt in range(4):
        try:
            if is_stop:
                out = call_transliterate(api_key, text, target_code)
                if out:
                    return out, True
                last_error = "empty transliteration"
            else:
                out = call_mayura(api_key, text, target_code)
                if out and token_counts(out) == token_counts(text):
                    return out, True
                last_error = f"placeholder mismatch: {out!r}"
        except urllib.error.HTTPError as e:
            last_error = f"HTTP {e.code}"
            if e.code == 402:
                sys.exit("Out of Sarvam credits (402). Add credits and run again.")
            if e.code not in (429, 500, 502, 503, 504):
                break
            wait = 10 * (attempt + 1)
            print(f"    {last_error}, waiting {wait}s...", flush=True)
            time.sleep(wait)
            continue
        except Exception as e:  # network errors
            last_error = str(e)
        time.sleep(2)
    print(f"    WARNING {key} -> {target_code}: {last_error}; using English", flush=True)
    return text, False


def js_string(value):
    return json.dumps(value, ensure_ascii=False)


def write_output(strings):
    lines = [
        "// Generated by translate_ui.py using Sarvam AI Mayura (mayura:v1).",
        "// Do not edit by hand: change translate_ui.py and run it again.",
        "",
        "export const LANGUAGES = [",
    ]
    for code, native, english, mayura in LANGUAGES:
        lines.append(
            f"  {{ code: {js_string(code)}, native: {js_string(native)}, "
            f"english: {js_string(english)}, mayura: {js_string(mayura)} }},"
        )
    lines.append("];")
    lines.append("")
    lines.append("export const DINDI_WORD = {")
    for code, *_ in LANGUAGES:
        lines.append(f"  {code}: {js_string(DINDI_WORD[code])},")
    lines.append("};")
    lines.append("")
    lines.append("export const WARI_WORD = {")
    for code, *_ in LANGUAGES:
        lines.append(f"  {code}: {js_string(WARI_WORD[code])},")
    lines.append("};")
    lines.append("")
    lines.append("export const APP_NAME = {")
    for code, *_ in LANGUAGES:
        lines.append(f"  {code}: {js_string(APP_NAME[code])},")
    lines.append("};")
    lines.append("")
    lines.append("export const STRINGS = {")
    for code, *_ in LANGUAGES:
        lines.append(f"  {code}: {{")
        for key, *_ in UI:
            lines.append(f"    {js_string(key)}: {js_string(strings[code][key])},")
        lines.append("  },")
    lines.append("};")
    lines.append("")
    OUT_FILE.write_text("\n".join(lines), "utf-8")


def main():
    parser = argparse.ArgumentParser(description="Generate UI translations with Sarvam Mayura.")
    parser.add_argument("--dry-run", action="store_true", help="show what would be translated")
    parser.add_argument("--force", action="store_true", help="ignore the cache")
    parser.add_argument("--lang", action="append", default=[], help="only these language codes (e.g. --lang hi,ta)")
    args = parser.parse_args()

    wanted = []
    for item in args.lang:
        wanted.extend(part.strip() for part in item.split(",") if part.strip())
    targets = [code for code, _, _, _ in LANGUAGES if code not in ("mr", "en") and (not wanted or code in wanted)]
    unknown = [code for code in wanted if code not in [c for c, *_ in LANGUAGES]]
    if unknown:
        sys.exit(f"Unknown language code(s): {', '.join(unknown)}")

    cache = {} if args.force else load_cache()
    strings = {code: {} for code, *_ in LANGUAGES}
    EN = {key: en for key, en, _ in UI}
    MR = {key: mr for key, _, mr in UI}
    for key, en, mr in UI:
        strings["en"][key] = en
        strings["mr"][key] = mr

    pending = []
    for code, _, _, mayura in LANGUAGES:
        if code in ("mr", "en") or code not in targets:
            continue
        for key, en, _ in UI:
            if key in SKIP_KEYS or (code, key) in SKIP_PAIRS:
                continue
            cache_key = f"{code}|{key}"
            if cache_key in cache:
                strings[code][key] = cache[cache_key]
            else:
                pending.append((code, mayura, key, en))

    print(f"{len(UI)} strings x {len(targets)} languages; {len(pending)} API calls needed.", flush=True)
    if args.dry_run:
        for code, mayura, key, en in pending[:20]:
            print(f"  {code} {key}: {en}")
        if len(pending) > 20:
            print(f"  ... and {len(pending) - 20} more")
        return

    if pending:
        api_key = load_api_key()
        limiter = RateLimiter(SLEEP_BETWEEN_CALLS)
        cache_lock = threading.Lock()

        def work(item):
            i, (code, mayura, key, en) = item
            limiter.wait()
            text = MR[key] if key in STOP_KEYS else en
            out, ok = translate_one(api_key, key, text, mayura)
            with cache_lock:
                strings[code][key] = out
                if ok:
                    cache[f"{code}|{key}"] = out
                    save_cache(cache)
            print(f"[{i}/{len(pending)}] {code} {key}", flush=True)

        with ThreadPoolExecutor(max_workers=20) as pool:
            list(pool.map(work, enumerate(pending, 1)))

    # Languages not requested this run: keep their cached values if any
    for code, *_ in LANGUAGES:
        if code in ("mr", "en"):
            continue
        for key, en, _ in UI:
            if key not in strings[code]:
                strings[code][key] = cache.get(f"{code}|{key}", en)

    # Manual fixes first, so the names below use the corrected stop spellings
    for (code, key), value in OVERRIDES.items():
        if code in strings and key in strings[code]:
            strings[code][key] = value

    # Names and credits are not machine-translated
    for code, *_ in LANGUAGES:
        if code not in strings:
            continue
        strings[code]["dindi.inviteTitle"] = f"{APP_NAME[code]} {DINDI_WORD[code]}"
        strings[code]["tab.dindi"] = DINDI_WORD[code]
        strings[code]["tab.walk"] = "Walk" if code == "en" else WARI_WORD[code]
        strings[code]["setup.pandharpurWari"] = f"{strings[code]['stop.pandharpur']} {WARI_WORD[code]}"
        if code != "mr":
            for key in ("about.art", "about.audio", "about.translations", "about.assistant"):
                strings[code][key] = EN[key]

    write_output(strings)
    print(f"Wrote {OUT_FILE}", flush=True)


if __name__ == "__main__":
    main()
