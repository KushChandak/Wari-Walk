// Time-of-day test with a mocked clock at 03:00, 07:00, 13:00, 18:30 and 22:00.
// Asserts phase, sky colours, stars, sun/moon, smooth blending, the Settings toggle
// and that the rendered map uses the sky colour for the current time.
import { startStatic, launchBrowser, newPage, waitForApp, register, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;
const checks = [];
const check = (cond, msg) => { checks.push([!!cond, msg]); if (!cond) failed++; };
const near = (a, b, tol = 2) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

const CASES = [
  { time: "2026-05-15T03:00:00", phase: "night", skyTop: [13, 22, 48], skyBottom: [31, 45, 75], stars: 0.9, lightAlpha: 0.413, sun: "moon" },
  { time: "2026-05-15T07:00:00", phase: "dawn", skyTop: [100, 144, 201], skyBottom: [238, 204, 173], stars: 0.067, lightAlpha: 0.13, sun: "sun" },
  { time: "2026-05-15T13:00:00", phase: "day", skyTop: [104, 172, 232], skyBottom: [198, 230, 247], stars: 0, lightAlpha: 0.02, sun: "sun" },
  { time: "2026-05-15T18:30:00", phase: "evening", skyTop: [58, 62, 122], skyBottom: [236, 120, 86], stars: 0.22, lightAlpha: 0.25, sun: "sun" },
  { time: "2026-05-15T22:00:00", phase: "night", skyTop: [13, 21, 46], skyBottom: [28, 41, 71], stars: 0.95, lightAlpha: 0.41, sun: "moon" },
];

try {
  for (const c of CASES) {
    const { context, page, problems } = await newPage(browser, { time: c.time });
    await waitForApp(page, server.url);
    const st = await page.evaluate(() => window.__wari.getTimeState());
    check(st.phase === c.phase, `${c.time}: phase ${st.phase} === ${c.phase}`);
    check(near(st.skyTopRgb, c.skyTop), `${c.time}: skyTop ${st.skyTopRgb} ≈ ${c.skyTop}`);
    check(near(st.skyBottomRgb, c.skyBottom), `${c.time}: skyBottom ${st.skyBottomRgb} ≈ ${c.skyBottom}`);
    check(Math.abs(st.starAlpha - c.stars) < 0.02, `${c.time}: stars ${st.starAlpha.toFixed(3)} ≈ ${c.stars}`);
    check(Math.abs(st.lightAlpha - c.lightAlpha) < 0.02, `${c.time}: lightAlpha ${st.lightAlpha.toFixed(3)} ≈ ${c.lightAlpha}`);
    check(st.sun && st.sun.type === c.sun && st.sun.visible === true, `${c.time}: sun/moon is ${c.sun}`);
    check(problems.length === 0, `${c.time}: no console errors/warnings: ${problems.join(" | ")}`);
    await context.close();
  }

  // boundaries, smooth blend, toggle, rendered sky colour
  {
    const { context, page, problems } = await newPage(browser, { time: "2026-05-15T12:00:00" });
    await waitForApp(page, server.url);
    const out = await page.evaluate(() => {
      const d = (h, m = 0) => new Date(2026, 4, 15, h, m, 0);
      const at = (h, m) => window.__wari.getTimeStateAt(d(h, m));
      const phases = [0, 4.99, 5, 8.99, 9, 16.99, 17, 19.99, 20, 23.99].map((h) => window.__wari.phaseAtHour(h));
      const a = at(7, 59), b = at(8, 1), c = at(19, 59), e = at(20, 1), day = at(13, 0), night = at(3, 0);
      window.__wari.store.setSetting("followTime", false, true);
      const off = window.__wari.getTimeState();
      window.__wari.store.setSetting("followTime", true, true);
      return { phases, a: a.skyTopRgb, b: b.skyTopRgb, c: c.skyTopRgb, e: e.skyTopRgb, day, night, off };
    });
    check(out.phases.join(",") === "night,night,dawn,dawn,day,day,evening,evening,night,night", "phase boundaries at 05:00, 09:00, 17:00, 20:00");
    check(near(out.a, out.b, 3), "smooth blend across 08:00 (no jump)");
    check(near(out.c, out.e, 3), "smooth blend across 20:00 (no jump)");
    const lum = (rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    check(lum(out.night.skyBottomRgb) < lum(out.day.skyBottomRgb) - 80, "night sky is much darker than day sky");
    check(out.night.starAlpha > 0.8 && out.day.starAlpha === 0, "stars visible at night, none at day");
    check(out.day.sun.type === "sun" && out.night.sun.type === "moon", "sun by day, moon at night");
    check(out.off.phase === "day" && out.off.forcedDay === true && near(out.off.skyBottomRgb, [198, 230, 247]), "follow time of day OFF uses the day look");
    check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));
    await context.close();
  }
  for (const [time, expected] of [["2026-05-15T13:00:00", "rgb(198,230,247)"], ["2026-05-15T03:00:00", "rgb(31,45,75)"]]) {
    const { context, page, problems } = await newPage(browser, { time });
    await waitForApp(page, server.url);
    await register(page, { name: "K", gender: "female", lang: "en" });
    await page.evaluate(() => window.__wari.startYatra("char-dham"));
    await page.waitForSelector('[data-testid="map-svg"]');
    await page.waitForTimeout(250);
    const fill = await page.evaluate(() => document.querySelector('[data-testid="map-svg"] rect').getAttribute("fill"));
    check(fill === expected, `${time}: rendered map sky rect uses ${expected} (got ${fill})`);
    check(problems.length === 0, `${time}: no console errors/warnings: ${problems.join(" | ")}`);
    await context.close();
  }
  const passed = checks.filter((c) => c[0]).length;
  report("time of day (03:00, 07:00, 13:00, 18:30, 22:00)", passed === checks.length, `${passed}/${checks.length} checks`);
  for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
} finally {
  await browser.close();
  server.stop();
}
if (failed) { console.log(`TIME TESTS FAILED: ${failed}`); process.exit(1); }
console.log("TIME TESTS PASSED");
