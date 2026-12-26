// Map environment: time of day, Char Dham seasons and camera clamp.

// ---------- time of day ----------
const KEYS = [
  { h: 0.0, skyTop: [10, 18, 40], skyBottom: [24, 38, 66], light: [40, 55, 95], lightAlpha: 0.42, water: [40, 70, 110], shadow: 0.1, stars: 1.0 },
  { h: 4.5, skyTop: [14, 24, 52], skyBottom: [34, 48, 80], light: [46, 60, 100], lightAlpha: 0.4, water: [46, 76, 116], shadow: 0.1, stars: 0.85 },
  { h: 5.0, skyTop: [46, 62, 110], skyBottom: [150, 110, 120], light: [120, 110, 150], lightAlpha: 0.3, water: [80, 100, 140], shadow: 0.11, stars: 0.5 },
  { h: 6.5, skyTop: [92, 130, 190], skyBottom: [250, 190, 140], light: [255, 200, 160], lightAlpha: 0.16, water: [120, 150, 185], shadow: 0.13, stars: 0.1 },
  { h: 8.0, skyTop: [116, 172, 224], skyBottom: [214, 232, 240], light: [255, 236, 210], lightAlpha: 0.07, water: [126, 178, 214], shadow: 0.15, stars: 0.0 },
  { h: 9.0, skyTop: [110, 175, 230], skyBottom: [200, 230, 245], light: [255, 255, 240], lightAlpha: 0.03, water: [127, 183, 220], shadow: 0.16, stars: 0.0 },
  { h: 13.0, skyTop: [104, 172, 232], skyBottom: [198, 230, 247], light: [255, 255, 245], lightAlpha: 0.02, water: [127, 183, 220], shadow: 0.17, stars: 0.0 },
  { h: 16.0, skyTop: [116, 168, 222], skyBottom: [226, 224, 210], light: [255, 240, 210], lightAlpha: 0.06, water: [127, 178, 214], shadow: 0.15, stars: 0.0 },
  { h: 17.0, skyTop: [92, 104, 164], skyBottom: [250, 160, 100], light: [255, 170, 100], lightAlpha: 0.18, water: [150, 135, 155], shadow: 0.14, stars: 0.03 },
  { h: 18.5, skyTop: [58, 62, 122], skyBottom: [236, 120, 86], light: [250, 130, 90], lightAlpha: 0.25, water: [112, 104, 144], shadow: 0.12, stars: 0.22 },
  { h: 20.0, skyTop: [16, 24, 52], skyBottom: [32, 44, 76], light: [50, 64, 110], lightAlpha: 0.4, water: [46, 76, 116], shadow: 0.1, stars: 0.9 },
  { h: 24.0, skyTop: [10, 18, 40], skyBottom: [24, 38, 66], light: [40, 55, 95], lightAlpha: 0.42, water: [40, 70, 110], shadow: 0.1, stars: 1.0 },
];
const DAY_STATE = {
  hour: 13, phase: "day", forcedDay: true, skyTopRgb: [104, 172, 232], skyBottomRgb: [198, 230, 247], lightRgb: [255, 255, 245],
  lightAlpha: 0.02, waterRgb: [127, 183, 220], shadowAlpha: 0.17, starAlpha: 0, sun: { type: "sun", x: 0.62, y: 0.22, visible: true },
};

export function phaseAtHour(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 20 || h < 5) return "night";
  if (h < 9) return "dawn";
  if (h < 17) return "day";
  return "evening";
}
const lerp = (a, b, t) => a + (b - a) * t;
const lerpRgb = (a, b, t) => [Math.round(lerp(a[0], b[0], t)), Math.round(lerp(a[1], b[1], t)), Math.round(lerp(a[2], b[2], t))];
export const rgbCss = (c, alpha = 1) => (alpha >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`);

function sunMoon(hour) {
  if (hour >= 5.5 && hour <= 18.5) {
    const t = (hour - 5.5) / 13;
    return { type: "sun", x: 0.12 + 0.76 * t, y: 0.78 - 0.56 * Math.sin(Math.PI * t), visible: true };
  }
  const h = hour < 12 ? hour + 24 : hour;
  const t = Math.max(0, Math.min(1, (h - 19) / 11));
  return { type: "moon", x: 0.12 + 0.76 * t, y: 0.78 - 0.5 * Math.sin(Math.PI * t), visible: true };
}

export function getTimeStateAt(date) {
  const d = date instanceof Date ? date : new Date(date);
  const hour = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
  let a = KEYS[0], b = KEYS[KEYS.length - 1];
  for (let i = 0; i < KEYS.length - 1; i++) if (hour >= KEYS[i].h && hour <= KEYS[i + 1].h) { a = KEYS[i]; b = KEYS[i + 1]; break; }
  const t = Math.max(0, Math.min(1, (hour - a.h) / (b.h - a.h || 1)));
  const skyTopRgb = lerpRgb(a.skyTop, b.skyTop, t), skyBottomRgb = lerpRgb(a.skyBottom, b.skyBottom, t);
  const lightRgb = lerpRgb(a.light, b.light, t), waterRgb = lerpRgb(a.water, b.water, t);
  const state = {
    hour, phase: phaseAtHour(hour), forcedDay: false, skyTopRgb, skyBottomRgb, lightRgb, waterRgb,
    lightAlpha: lerp(a.lightAlpha, b.lightAlpha, t), shadowAlpha: lerp(a.shadow, b.shadow, t), starAlpha: lerp(a.stars, b.stars, t), sun: sunMoon(hour),
  };
  state.skyTop = rgbCss(skyTopRgb); state.skyBottom = rgbCss(skyBottomRgb); state.lightTint = rgbCss(lightRgb); state.waterTint = rgbCss(waterRgb);
  return state;
}
export function getTimeState(date, followTime = true) { return followTime ? getTimeStateAt(date) : { ...DAY_STATE }; }

// ---------- seasons (Char Dham) ----------
export const SEASON_KEYS = ["summer", "monsoon", "autumn", "winter"];
export const SEASON_PARAMS = {
  summer: { snowLine: 0.16, snowAmount: 0.35, rain: 0, mist: 0.05, cloud: 0.15, green: 1.0, golden: 0.0, frozen: 0.0, bareTrees: 0.0, riverWidth: 1.0 },
  monsoon: { snowLine: 0.12, snowAmount: 0.25, rain: 0.8, mist: 0.45, cloud: 0.7, green: 1.25, golden: 0.0, frozen: 0.0, bareTrees: 0.0, riverWidth: 1.25 },
  autumn: { snowLine: 0.24, snowAmount: 0.6, rain: 0.0, mist: 0.12, cloud: 0.2, green: 0.95, golden: 0.45, frozen: 0.0, bareTrees: 0.1, riverWidth: 0.95 },
  winter: { snowLine: 0.62, snowAmount: 1.0, rain: 0.0, mist: 0.2, cloud: 0.3, green: 0.6, golden: 0.0, frozen: 0.85, bareTrees: 0.85, riverWidth: 0.8 },
};
export function seasonForDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  const m = d.getMonth() + 1, day = d.getDate();
  if (m === 5 || m === 6) return "summer";
  if (m >= 7 && m <= 9) return "monsoon";
  if (m === 10 || (m === 11 && day <= 15)) return "autumn";
  return "winter";
}
export function getSeasonState(date, settings, yatra) {
  if (!yatra || !yatra.hasSeasons) return { active: false, season: null, params: null, source: "none" };
  const follow = settings ? settings.followSeason !== false : true;
  const season = follow ? seasonForDate(date) : SEASON_KEYS.includes(settings.manualSeason) ? settings.manualSeason : "summer";
  return { active: true, season, params: SEASON_PARAMS[season], source: follow ? "date" : "manual" };
}

// ---------- camera clamp (no tile repeat, no mirror) ----------
export const CAMERA_MARGIN = 140;
export function clampCamera(cameraY, mapHeight, viewHeight, margin = CAMERA_MARGIN) {
  const min = -margin, max = Math.max(min, mapHeight - viewHeight + margin);
  return Math.min(max, Math.max(min, cameraY));
}
export function cameraForWalker(walkerY, viewHeight, mapHeight, anchor = 0.62, margin = CAMERA_MARGIN) {
  return clampCamera(walkerY - viewHeight * anchor, mapHeight, viewHeight, margin);
}
export function cameraInfo(cameraY, mapHeight, viewHeight, margin = CAMERA_MARGIN) {
  const min = -margin, max = Math.max(min, mapHeight - viewHeight + margin);
  const clamped = Math.min(max, Math.max(min, cameraY));
  return { cameraY: clamped, clamped: clamped !== cameraY, min, max, beyondEnd: clamped < 0, beyondStart: clamped + viewHeight > mapHeight };
}
