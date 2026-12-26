// One entry per stop for the Kedarnath Yatra: translation key, Marathi, English, km, picture, position on the map.
// The 3 stories for each stop live in kedarnath_stories.js (same order as this list).
// km = cumulative road/trek distance from Haridwar to Kedarnath (~221 km).
export const KEDARNATH_STOPS = [
  { key: "stop.haridwar", name: ["हरिद्वार", "Haridwar"], km: 0, x: 180, y: 1430, art: require("./assets/wari/art_ked_haridwar.png") },
  { key: "stop.rishikesh", name: ["ऋषिकेश", "Rishikesh"], km: 25, x: 100, y: 1300, art: require("./assets/wari/art_ked_rishikesh.png") },
  { key: "stop.devprayag", name: ["देवप्रयाग", "Devprayag"], km: 70, x: 260, y: 1170, art: require("./assets/wari/art_ked_devprayag.png") },
  { key: "stop.srinagar", name: ["श्रीनगर", "Srinagar"], km: 100, x: 120, y: 1040, art: require("./assets/wari/art_ked_srinagar.png") },
  { key: "stop.rudraprayag", name: ["रुद्रप्रयाग", "Rudraprayag"], km: 135, x: 270, y: 910, art: require("./assets/wari/art_ked_rudraprayag.png") },
  { key: "stop.ukhimath", name: ["उखीमठ", "Ukhimath"], km: 170, x: 140, y: 780, art: require("./assets/wari/art_ked_ukhimath.png") },
  { key: "stop.guptkashi", name: ["गुप्तकाशी", "Guptkashi"], km: 185, x: 260, y: 650, art: require("./assets/wari/art_ked_guptkashi.png") },
  { key: "stop.sonprayag", name: ["सोनप्रयाग", "Sonprayag"], km: 200, x: 130, y: 520, art: require("./assets/wari/art_ked_sonprayag.png") },
  { key: "stop.gaurikund", name: ["गौरीकुंड", "Gaurikund"], km: 205, x: 240, y: 390, art: require("./assets/wari/art_ked_gaurikund.png") },
  { key: "stop.kedarnath", name: ["केदारनाथ", "Kedarnath"], km: 221, x: 180, y: 200, art: require("./assets/wari/art_ked_kedarnath.png") },
];
