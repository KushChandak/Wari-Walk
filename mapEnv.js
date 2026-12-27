// Map environment: three simple times of day (morning, day, evening) and camera clamp.

// ---------- time of day: morning / day / evening only ----------
const MODES = {
  morning: {
    phase: "morning", skyTopRgb: [150, 190, 225], skyBottomRgb: [250, 225, 190], lightRgb: [255, 235, 205], lightAlpha: 0.08,
    waterRgb: [140, 185, 215], shadowAlpha: 0.14, starAlpha: 0, sun: { type: "sun", x: 0.25, y: 0.3, visible: true },
  },
  day: {
    phase: "day", skyTopRgb: [104, 172, 232], skyBottomRgb: [198, 230, 247], lightRgb: [255, 255, 245], lightAlpha: 0.02,
    waterRgb: [127, 183, 220], shadowAlpha: 0.17, starAlpha: 0, sun: { type: "sun", x: 0.62, y: 0.22, visible: true },
  },
  evening: {
    phase: "evening", skyTopRgb: [92, 104, 164], skyBottomRgb: [250, 160, 100], lightRgb: [255, 170, 100], lightAlpha: 0.18,
    waterRgb: [150, 135, 135], shadowAlpha: 0.14, starAlpha: 0, sun: { type: "sun", x: 0.85, y: 0.55, visible: true },
  },
};

export function phaseAtHour(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 10) return "morning";
  if (h >= 10 && h < 17) return "day";
  return "evening";
}
export const rgbCss = (c, alpha = 1) => (alpha >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`);

export function getTimeStateAt(date) {
  const d = date instanceof Date ? date : new Date(date);
  const hour = d.getHours() + d.getMinutes() / 60;
  const m = MODES[phaseAtHour(hour)];
  return { hour, ...m, skyTop: rgbCss(m.skyTopRgb), skyBottom: rgbCss(m.skyBottomRgb), lightTint: rgbCss(m.lightRgb), waterTint: rgbCss(m.waterRgb) };
}
export function getTimeState(date, followTime = true) {
  if (followTime === false) {
    const m = MODES.day;
    return { hour: 12, ...m, forcedDay: true, skyTop: rgbCss(m.skyTopRgb), skyBottom: rgbCss(m.skyBottomRgb), lightTint: rgbCss(m.lightRgb), waterTint: rgbCss(m.waterRgb) };
  }
  return getTimeStateAt(date);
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
