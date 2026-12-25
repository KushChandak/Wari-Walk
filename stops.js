// One entry per stop: Marathi, English, km, picture, position on the map.
// The 3 stories for each stop live in stories.js (same order as this list).
//
// km = cumulative road distance along the Sant Dnyaneshwar Palkhi route
// (Alandi -> Pune -> Saswad -> Jejuri -> Walhe -> Lonand -> Taradgaon -> Phaltan
//  -> Barad -> Natepute -> Malshiras -> Velapur -> Bhandishegaon -> Wakhari -> Pandharpur),
// rounded to whole km. Total ~239 km (about 240 km).
// Stage distances: Hindupad Palkhi route distances; Natepute-Malshiras 18 km,
// Malshiras-Velapur 18 km (road distance).
export const STOPS = [
  { name: ["आळंदी", "Alandi"], km: 0, x: 180, y: 1430, art: require("./assets/wari/art_2820b.png") },
  { name: ["पुणे", "Pune"], km: 26, x: 85, y: 1330, art: require("./assets/wari/art_f9337.png") },
  { name: ["सासवड", "Saswad"], km: 55, x: 250, y: 1230, art: require("./assets/wari/art_2820b.png") },
  { name: ["जेजुरी", "Jejuri"], km: 73, x: 110, y: 1130, art: require("./assets/wari/art_71ddf.png") },
  { name: ["लोणंद", "Lonand"], km: 104, x: 270, y: 1030, art: require("./assets/wari/art_c08aa.png") },
  { name: ["तरडगाव", "Taradgaon"], km: 114, x: 160, y: 930, art: require("./assets/wari/art_d6c2f.png") },
  { name: ["फलटण", "Phaltan"], km: 135, x: 75, y: 830, art: require("./assets/wari/art_2820b.png") },
  { name: ["बरड", "Barad"], km: 153, x: 230, y: 730, art: require("./assets/wari/art_dc3cd.png") },
  { name: ["नातेपुते", "Natepute"], km: 173, x: 280, y: 630, art: require("./assets/wari/art_dc3cd.png") },
  { name: ["माळशिरस", "Malshiras"], km: 191, x: 130, y: 530, art: require("./assets/wari/art_dc3cd.png") },
  { name: ["वेळापूर", "Velapur"], km: 209, x: 80, y: 430, art: require("./assets/wari/art_2820b.png") },
  { name: ["भंडीशेगाव", "Bhandishegaon"], km: 225, x: 240, y: 330, art: require("./assets/wari/art_dc3cd.png") },
  { name: ["वाखरी", "Wakhari"], km: 233, x: 110, y: 230, art: require("./assets/wari/art_2caeb.png") },
  { name: ["पंढरपूर", "Pandharpur"], km: 239, x: 180, y: 130, art: require("./assets/wari/art_28db4.png") },
];
