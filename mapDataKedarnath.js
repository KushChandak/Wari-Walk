// Kedarnath Yatra map data (Haridwar to Kedarnath). Logical size 720 x 3000.
const tree = (n, variant, x, y, r, cluster) => ({ id: "tree-" + n, type: "tree", variant, x, y, r, cluster });
const grass = (n, x, y) => ({ id: "grass-" + n, type: "grass", x, y, r: 10 });
const flower = (n, x, y) => ({ id: "flower-" + n, type: "flowers", x, y, r: 10 });
const rock = (n, x, y, r = 15) => ({ id: "rock-" + n, type: "rock", x, y, r });
const hut = (id, x, y) => ({ id: "hut-" + id, type: "hut", x, y, w: 56, h: 44 });

export const KEDARNATH_MAP = {
  id: "kedarnath", width: 720, height: 3000, theme: "himalaya",
  palette: {
    grass: "#A9C68A", grassAlt: "#9BBB7C", alpine: "#B9C6B2", snow: "#F2F6F9", path: "#EAD9B6", pathEdge: "#C8B287",
    water: "#7FB7DC", waterDeep: "#5E9BC6", shore: "#D8CDAE", rock: "#B8B2A6", mountainFar: "#BCCADB", mountainNear: "#8FA4BA",
    snowCap: "#F8FBFD", treePine: "#3F6B52", treeDeodar: "#2F5A45", treeRhodo: "#4E7A55", rhodoFlower: "#C8556A",
    temple: "#EADDC4", templeRoof: "#C97B3C", arch: "#D9A05B", hutRoof: "#B5653C", hutWall: "#EFE3CC", bridge: "#B98B5E", bridgeRail: "#8A5F3A",
  },
  terrain: [
    { type: "alpine", points: [[0, 0], [720, 0], [720, 1100], [0, 1100]] },
    { type: "snowfield", points: [[0, 0], [720, 0], [720, 520], [0, 520]] },
    { type: "meadow", points: [[40, 2700], [220, 2640], [260, 2800], [80, 2880]] },
    { type: "meadow", points: [[500, 1400], [680, 1360], [700, 1500], [520, 1540]] },
  ],
  mountains: [
    { id: "peak-north-1", layer: "far", snowCap: true, points: [[0, 380], [130, 200], [260, 380]] },
    { id: "peak-north-2", layer: "far", snowCap: true, points: [[290, 370], [440, 190], [590, 370]] },
    { id: "peak-north-3", layer: "near", snowCap: true, points: [[560, 380], [680, 210], [720, 380]] },
    { id: "peak-west-1", layer: "near", snowCap: true, points: [[0, 1250], [50, 1060], [110, 1250]] },
    { id: "peak-east-1", layer: "far", snowCap: true, points: [[600, 2000], [660, 1780], [720, 2000]] },
  ],
  water: [
    { id: "river-bhagirathi", type: "river", name: "Bhagirathi", width: 30, points: [[10, 2170], [180, 2192], [470, 2220], [620, 2234], [710, 2248]] },
    { id: "river-mandakini", type: "river", name: "Mandakini", width: 30, points: [[10, 1650], [200, 1662], [470, 1700], [610, 1712], [710, 1724]] },
    { id: "river-alaknanda", type: "river", name: "Alaknanda", width: 32, points: [[10, 1130], [180, 1142], [470, 1180], [620, 1194], [710, 1208]] },
  ],
  paths: [{
    id: "path-main", width: 16,
    points: [
      [360, 2860], [360, 2760], [300, 2690], [250, 2600], [250, 2500], [330, 2430], [420, 2370], [470, 2340], [470, 2280],
      [470, 2160], [390, 2110], [290, 2080], [290, 1980], [370, 1910], [450, 1850], [470, 1820], [470, 1760], [470, 1640],
      [390, 1590], [290, 1560], [290, 1460], [370, 1390], [450, 1330], [470, 1300], [470, 1240], [470, 1120], [390, 1070],
      [290, 1040], [290, 940], [370, 870], [450, 810], [470, 780], [470, 680], [390, 610], [280, 520],
    ],
  }],
  waypoints: [
    { id: "haridwar", x: 360, y: 2860, pathIndex: 0, labelSide: "right" },
    { id: "rishikesh", x: 250, y: 2600, pathIndex: 3, labelSide: "left" },
    { id: "devprayag", x: 470, y: 2340, pathIndex: 7, labelSide: "right" },
    { id: "srinagar", x: 290, y: 2080, pathIndex: 11, labelSide: "left" },
    { id: "rudraprayag", x: 470, y: 1820, pathIndex: 15, labelSide: "right" },
    { id: "ukhimath", x: 290, y: 1560, pathIndex: 19, labelSide: "left" },
    { id: "guptkashi", x: 470, y: 1300, pathIndex: 23, labelSide: "right" },
    { id: "sonprayag", x: 290, y: 1040, pathIndex: 27, labelSide: "left" },
    { id: "gaurikund", x: 470, y: 780, pathIndex: 31, labelSide: "right" },
    { id: "kedarnath", x: 280, y: 520, pathIndex: 34, labelSide: "left" },
  ],
  objects: [
    { id: "bridge-bhagirathi", type: "bridge", x1: 470, y1: 2192, x2: 470, y2: 2248, width: 22, pathId: "path-main" },
    { id: "bridge-mandakini", type: "bridge", x1: 470, y1: 1672, x2: 470, y2: 1728, width: 22, pathId: "path-main" },
    { id: "bridge-alaknanda", type: "bridge", x1: 470, y1: 1152, x2: 470, y2: 1208, width: 22, pathId: "path-main" },
    { id: "arch-haridwar", type: "arch", x: 360, y: 2790, w: 76, h: 26, angle: 90 },
    { id: "arch-kedarnath", type: "arch", x: 338.1, y: 567.5, w: 76, h: 26, angle: 39 },
    { id: "temple-kedarnath", type: "temple", x: 110, y: 450, w: 110, h: 100, variant: "himalaya" },
    hut("rishikesh", 110, 2520), hut("devprayag", 620, 2440), hut("srinagar", 110, 2000), hut("rudraprayag", 620, 1900),
    hut("ukhimath", 110, 1500), hut("guptkashi", 620, 1400), hut("sonprayag", 110, 980), hut("gaurikund", 620, 860),
    rock(1, 180, 2720, 16), rock(2, 540, 2440), rock(3, 180, 2000, 16), rock(4, 540, 1900), rock(5, 180, 1620, 16),
    rock(6, 540, 1460), rock(7, 180, 1180, 16), rock(8, 540, 900), rock(9, 180, 660, 16), rock(10, 540, 560),
    tree(1, "pine", 95, 2700, 26, "f1"), tree(2, "deodar", 140, 2670, 22, "f1"), tree(3, "rhodo", 70, 2730, 20, "f1"),
    tree(4, "deodar", 625, 2540, 24, "f2"), tree(5, "pine", 665, 2510, 22, "f2"), tree(6, "rhodo", 600, 2490, 20, "f2"),
    tree(7, "pine", 95, 2340, 26, "f3"), tree(8, "deodar", 140, 2310, 22, "f3"), tree(9, "rhodo", 70, 2370, 20, "f3"),
    tree(10, "pine", 625, 2120, 24, "f4"), tree(11, "deodar", 665, 2090, 22, "f4"), tree(12, "rhodo", 600, 2070, 20, "f4"),
    tree(13, "deodar", 95, 1840, 26, "f5"), tree(14, "pine", 140, 1810, 22, "f5"), tree(15, "rhodo", 70, 1870, 20, "f5"),
    tree(16, "pine", 625, 1600, 24, "f6"), tree(17, "deodar", 665, 1570, 22, "f6"), tree(18, "rhodo", 600, 1550, 20, "f6"),
    tree(19, "pine", 95, 1340, 26, "f7"), tree(20, "deodar", 140, 1310, 22, "f7"), tree(21, "rhodo", 70, 1370, 20, "f7"),
    tree(22, "deodar", 625, 1080, 24, "f8"), tree(23, "pine", 665, 1050, 22, "f8"), tree(24, "rhodo", 600, 1030, 20, "f8"),
    tree(25, "pine", 95, 820, 26, "f9"), tree(26, "deodar", 140, 790, 22, "f9"), tree(27, "rhodo", 70, 850, 20, "f9"),
    tree(28, "pine", 625, 680, 24, "f10"), tree(29, "deodar", 665, 650, 22, "f10"), tree(30, "rhodo", 600, 630, 20, "f10"),
    tree(31, "deodar", 625, 2740, 24, "f11"), tree(32, "pine", 665, 2710, 22, "f11"), tree(33, "rhodo", 600, 2690, 20, "f11"),
    tree(34, "pine", 95, 2860, 24, "f12"), tree(35, "deodar", 140, 2830, 22, "f12"),
    grass(1, 230, 2800), grass(2, 500, 2560), grass(3, 220, 2240), grass(4, 510, 1980), grass(5, 225, 1700),
    grass(6, 510, 1420), grass(7, 220, 1120), grass(8, 510, 880), grass(9, 230, 600), grass(10, 500, 560),
    flower(1, 260, 2700), flower(2, 470, 2480), flower(3, 250, 2140), flower(4, 490, 1860), flower(5, 250, 1520),
    flower(6, 490, 1240), flower(7, 250, 960), flower(8, 490, 700),
  ],
};
