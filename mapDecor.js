// Side decorations for the illustrated maps: trees and village houses placed along
// the empty edges of the map. Coordinates are in map units (360 x 1500):
// x, y = centre of the picture, w, h = size on the map.
const BANYAN = require("./assets/wari/tree_banyan.png");
const MANGO = require("./assets/wari/tree_mango.png");
const NEEM = require("./assets/wari/tree_neem.png");
const HOUSE = require("./assets/wari/house.png");

const HOUSE_W = 84, HOUSE_H = 43;

export const MAP_DECOR = {
  pandharpur: [
    // Village houses over the six empty plots on the sides
    { img: HOUSE, x: 42, y: 52, w: HOUSE_W, h: HOUSE_H },
    { img: HOUSE, x: 302, y: 100, w: HOUSE_W, h: HOUSE_H },
    { img: HOUSE, x: 42, y: 502, w: HOUSE_W, h: HOUSE_H },
    { img: HOUSE, x: 272, y: 862, w: HOUSE_W, h: HOUSE_H },
    { img: HOUSE, x: 47, y: 982, w: HOUSE_W, h: HOUSE_H },
    { img: HOUSE, x: 242, y: 1312, w: 90, h: 46 },

    // Trees on the empty sides
    { img: NEEM, x: 20, y: 390, w: 38, h: 46 },
    { img: NEEM, x: 328, y: 300, w: 52, h: 63 },
    { img: NEEM, x: 330, y: 440, w: 48, h: 58 },
    { img: MANGO, x: 322, y: 755, w: 50, h: 55 },
    { img: NEEM, x: 330, y: 800, w: 50, h: 60 },
    { img: NEEM, x: 335, y: 1000, w: 46, h: 56 },
    { img: BANYAN, x: 334, y: 1055, w: 52, h: 45 },
    { img: BANYAN, x: 22, y: 1235, w: 44, h: 38 },
    { img: NEEM, x: 22, y: 1320, w: 40, h: 48 },
    { img: NEEM, x: 338, y: 1395, w: 42, h: 51 },
    { img: NEEM, x: 35, y: 1465, w: 50, h: 60 },
    { img: MANGO, x: 344, y: 1470, w: 36, h: 40 },
  ],
  kedarnath: [],
};
