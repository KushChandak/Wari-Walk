// Route data for the three yatras: waypoint ids, real distances (km) and the scale
// used to turn them into app kilometres. Map geometry lives in mapData*.js.
export const ROUTES = {
  pandharpur: {
    scale: 1, realTotalKm: 239,
    waypoints: [
      ["alandi", 0], ["pune", 26], ["saswad", 55], ["jejuri", 73], ["lonand", 104], ["taradgaon", 114],
      ["phaltan", 135], ["barad", 153], ["natepute", 173], ["malshiras", 191], ["velapur", 209],
      ["bhandishegaon", 225], ["wakhari", 233], ["pandharpur", 239],
    ],
  },
  kedarnath: {
    scale: 1, realTotalKm: 221,
    waypoints: [
      ["haridwar", 0], ["rishikesh", 25], ["devprayag", 70], ["srinagar", 100], ["rudraprayag", 135],
      ["ukhimath", 170], ["guptkashi", 185], ["sonprayag", 200], ["gaurikund", 205], ["kedarnath", 221],
    ],
  },
  "char-dham": {
    scale: 0.2, realTotalKm: 1096,
    waypoints: [
      ["haridwar", 0], ["rishikesh", 25], ["barkot", 210], ["janki-chatti", 255], ["yamunotri", 261],
      ["uttarkashi", 391], ["gangotri", 491], ["harsil", 516], ["guptkashi", 811], ["sonprayag", 841],
      ["gaurikund", 846], ["kedarnath", 863], ["joshimath", 1048], ["badrinath", 1093], ["mana", 1096],
    ],
  },
};
