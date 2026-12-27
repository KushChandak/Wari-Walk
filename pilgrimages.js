// All yatras share the same screen flow; only the data, map and theme change.
import { STOPS as PANDHARPUR_STOPS } from "./stops";
import { STORIES as PANDHARPUR_STORIES } from "./stories";
import { STORY_LABELS as PANDHARPUR_STORY_LABELS } from "./story_labels";
import { KEDARNATH_STOPS } from "./kedarnath_stops";
import { KEDARNATH_STORIES } from "./kedarnath_stories";
import { KEDARNATH_STORY_LABELS } from "./kedarnath_story_labels";
import { PANDHARPUR_RIVER_FRAMES, KEDARNATH_RIVER_FRAMES } from "./river_frames";
import { CHAR_DHAM_STOPS, CHAR_DHAM_STORIES } from "./charDhamStories";

export const PILGRIMAGES = {
  pandharpur: {
    id: "pandharpur",
    stops: PANDHARPUR_STOPS,
    stories: PANDHARPUR_STORIES,
    storyLabels: PANDHARPUR_STORY_LABELS,
    map: require("./assets/wari/map.jpg"),
    riverFrames: PANDHARPUR_RIVER_FRAMES,
    endKm: PANDHARPUR_STOPS[PANDHARPUR_STOPS.length - 1].km,
    startKm: 0,
    kmPerStep: 0.0007,
    realTotalKm: 239,
    hasSeasons: false,
    titleKey: "setup.pandharpurWari",
    subtitleKey: "setup.alandiToPandharpur",
    aboutKey: "yatra.pandharpur.about",
    destinationKey: "stop.pandharpur",
    greetingKey: "setup.greeting",
    letsGoKey: "setup.letsGo",
    startedKey: "setup.wariStarted",
    completeKey: "map.wariComplete",
    nextKey: "map.nextVillage",
    tabKey: "tab.walk",
    setupImage: require("./assets/wari/setup-temple.png"),
  },
  kedarnath: {
    id: "kedarnath",
    stops: KEDARNATH_STOPS,
    stories: KEDARNATH_STORIES,
    storyLabels: KEDARNATH_STORY_LABELS,
    map: require("./assets/wari/kedarnath_map.jpg"),
    riverFrames: KEDARNATH_RIVER_FRAMES,
    endKm: KEDARNATH_STOPS[KEDARNATH_STOPS.length - 1].km,
    startKm: 0,
    kmPerStep: 0.0007,
    realTotalKm: 221,
    hasSeasons: false,
    titleKey: "setup.kedarnathYatra",
    subtitleKey: "setup.haridwarToKedarnath",
    aboutKey: "yatra.kedarnath.about",
    destinationKey: "stop.kedarnath",
    greetingKey: "setup.greetingKedarnath",
    letsGoKey: "setup.letsGoKedarnath",
    startedKey: "setup.kedarnathStarted",
    completeKey: "map.yatraComplete",
    nextKey: "map.nextPlace",
    tabKey: "tab.yatra",
    setupImage: require("./assets/wari/setup-kedarnath.png"),
  },
  "char-dham": {
    id: "char-dham",
    stops: CHAR_DHAM_STOPS,
    stories: CHAR_DHAM_STORIES,
    storyLabels: {},
    map: require("./assets/wari/kedarnath_map.jpg"),
    riverFrames: KEDARNATH_RIVER_FRAMES,
    endKm: CHAR_DHAM_STOPS[CHAR_DHAM_STOPS.length - 1].km,
    startKm: 0,
    kmPerStep: 0.0007,
    realTotalKm: 1096,
    hasSeasons: true,
    titleKey: "yatra.chardham.name",
    subtitleKey: "yatra.chardham.subtitle",
    aboutKey: "yatra.chardham.about",
    destinationKey: "stop.mana",
    greetingKey: "setup.greetingKedarnath",
    letsGoKey: "setup.letsGoKedarnath",
    startedKey: "setup.kedarnathStarted",
    completeKey: "map.yatraComplete",
    nextKey: "map.nextPlace",
    tabKey: "tab.yatra",
    setupImage: require("./assets/wari/setup-kedarnath.png"),
  },
};

// Char Dham is hidden for now (data stays in PILGRIMAGES so it can be re-enabled later).
export const PILGRIMAGE_IDS = ["pandharpur", "kedarnath"];
