// Char Dham stops and stories, built from data/stories/*.json into the same shape
// the rest of the app uses (stops with key/name/km/art, stories per stop).
import { ROUTES } from "./mapRoutes";
import { STORY_TITLES } from "./data/storyTitles";
import intro from "./data/stories/intro.json";
import waypoints from "./data/stories/waypoints.json";
import yamunotri from "./data/stories/yamunotri.json";
import gangotri from "./data/stories/gangotri.json";
import kedarnath from "./data/stories/kedarnath.json";
import badrinath from "./data/stories/badrinath.json";

const FILES = [intro, waypoints, yamunotri, gangotri, kedarnath, badrinath];

const NAMES = {
  haridwar: ["हरिद्वार", "Haridwar"], rishikesh: ["ऋषिकेश", "Rishikesh"], barkot: ["बरकोट", "Barkot"],
  "janki-chatti": ["जानकी चट्टी", "Janki Chatti"], yamunotri: ["यमुनोत्री", "Yamunotri"], uttarkashi: ["उत्तरकाशी", "Uttarkashi"],
  gangotri: ["गंगोत्री", "Gangotri"], harsil: ["हर्षिल", "Harsil"], guptkashi: ["गुप्तकाशी", "Guptkashi"],
  sonprayag: ["सोनप्रयाग", "Sonprayag"], gaurikund: ["गौरीकुंड", "Gaurikund"], kedarnath: ["केदारनाथ", "Kedarnath"],
  joshimath: ["जोशीमठ", "Joshimath"], badrinath: ["बद्रीनाथ", "Badrinath"], mana: ["माना", "Mana"],
};
const ART = {
  haridwar: require("./assets/wari/art_ked_haridwar.png"), rishikesh: require("./assets/wari/art_ked_rishikesh.png"),
  barkot: require("./assets/wari/art_ked_guptkashi.png"), "janki-chatti": require("./assets/wari/art_ked_sonprayag.png"),
  yamunotri: require("./assets/wari/art_71ddf.png"), uttarkashi: require("./assets/wari/art_ked_rudraprayag.png"),
  gangotri: require("./assets/wari/art_28db4.png"), harsil: require("./assets/wari/art_ked_ukhimath.png"),
  guptkashi: require("./assets/wari/art_ked_guptkashi.png"), sonprayag: require("./assets/wari/art_ked_sonprayag.png"),
  gaurikund: require("./assets/wari/art_ked_gaurikund.png"), kedarnath: require("./assets/wari/art_ked_kedarnath.png"),
  joshimath: require("./assets/wari/art_ked_devprayag.png"), badrinath: require("./assets/wari/art_28db4.png"), mana: require("./assets/wari/art_ked_ukhimath.png"),
};

export const CHAR_DHAM_STOPS = ROUTES["char-dham"].waypoints.map(([id, realKm]) => ({
  key: "stop." + id, name: NAMES[id], km: Math.round(realKm * ROUTES["char-dham"].scale * 10) / 10, art: ART[id],
}));

export const CHAR_DHAM_STORIES = CHAR_DHAM_STOPS.map((stop) => {
  const id = stop.key.slice(5);
  const list = [];
  for (const file of FILES) {
    for (const ch of file.chapters) {
      if (ch.unlockAt !== id) continue;
      list.push({
        id: ch.id, label: [ch.title.hi, ch.title.en], text: ch.text.en.join("\n\n"),
        textByLang: ch.text, titleByLang: ch.title, sourceNotes: ch.sourceNotes, tts: true,
      });
    }
  }
  return list;
});

export function chapterTitle(story, lang) {
  return story.titleByLang?.[lang] || STORY_TITLES[lang]?.[story.id] || story.titleByLang?.en || story.label[1];
}
export function chapterText(story, lang) {
  const paras = story.textByLang?.[lang] || story.textByLang?.en || [];
  return { paragraphs: paras, langUsed: story.textByLang?.[lang] ? lang : "en" };
}
