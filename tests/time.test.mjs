// Time-of-day test with a mocked clock: morning, day and evening only.
// Asserts phase, sky colours, sun, the Settings toggle and that the rendered map
// sky gradient uses the current time's colours.
import { startStatic, launchBrowser, newPage, waitForApp, register, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;
const checks = [];
const check = (cond, msg) => { checks.push([!!cond, msg]); if (!cond) failed++; };
const near = (a, b, tol = 2) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

const CASES = [
  { time: "2026-05-15T03:00:00", phase: "evening", skyTop: [92, 104, 164], skyBottom: [250, 160, 100], lightAlpha: 0.18 },
  { time: "2026-05-15T07:00:00", phase: "morning", skyTop: [150, 190, 225], skyBottom: [250, 225, 190], lightAlpha: 0.08 },
  { time: "2026-05-15T13:00:00", phase: "day", skyTop: [104, 172, 232], skyBottom: [198, 230, 247], lightAlpha: 0.02 },
  { time: "2026-05-15T18:30:00", phase: "evening", skyTop: [92, 104, 164], skyBottom: [250, 160, 100], lightAlpha: 0.18 },
  { time: "2026-05-15T22:00:00", phase: "evening", skyTop: [92, 104, 164], skyBottom: [250, 160, 100], lightAlpha: 0.18 },
];

try {
  for (const c of CASES) {
    const { context, page, problems } = await newPage(browser, { time: c.time });
    await waitForApp(page, server.url);
    const st = await page.evaluate(() => window.__wari.getTimeState());
    check(st.phase === c.phase, `${c.time}: phase ${st.phase} === ${c.phase}`);
    check(near(st.skyTopRgb, c.skyTop), `${c.time}: skyTop ${st.skyTopRgb} ≈ ${c.skyTop}`);
    check(near(st.skyBottomRgb, c.skyBottom), `${c.time}: skyBottom ${st.skyBottomRgb} ≈ ${c.skyBottom}`);
    check(Math.abs(st.lightAlpha - c.lightAlpha) < 0.02, `${c.time}: lightAlpha ${st.lightAlpha.toFixed(3)} ≈ ${c.lightAlpha}`);
    check(st.sun && st.sun.type === "sun" && st.sun.visible === true, `${c.time}: sun is visible`);
    check(problems.length === 0, `${c.time}: no console errors/warnings: ${problems.join(" | ")}`);
    await context.close();
  }

  // boundaries, toggle, rendered sky gradient
  {
    const { context, page, problems } = await newPage(browser, { time: "2026-05-15T12:00:00" });
    await waitForApp(page, server.url);
    const out = await page.evaluate(() => {
      const d = (h, m = 0) => new Date(2026, 4, 15, h, m, 0);
      const at = (h, m) => window.__wari.getTimeStateAt(d(h, m));
      const phases = [0, 4.99, 5, 9.99, 10, 16.99, 17, 23.99].map((h) => window.__wari.phaseAtHour(h));
      const morning = at(7, 0), day = at(13, 0), evening = at(18, 30);
      window.__wari.store.setSetting("followTime", false, true);
      const off = window.__wari.getTimeState();
      window.__wari.store.setSetting("followTime", true, true);
      return { phases, morning, day, evening, off };
    });
    check(out.phases.join(",") === "evening,evening,morning,morning,day,day,evening,evening", "phase boundaries at 05:00, 10:00, 17:00");
    const lum = (rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    check(lum(out.morning.skyBottomRgb) > lum(out.evening.skyBottomRgb), "morning sky is brighter than evening sky");
    check(out.day.sun.type === "sun" && out.evening.sun.type === "sun", "sun is shown in all three modes");
    check(out.off.phase === "day" && out.off.forcedDay === true && near(out.off.skyBottomRgb, [198, 230, 247]), "follow time of day OFF uses the day look");
    check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));
    await context.close();
  }
  for (const [time, expected] of [["2026-05-15T13:00:00", "rgb(104,172,232)"], ["2026-05-15T03:00:00", "rgb(92,104,164)"]]) {
    const { context, page, problems } = await newPage(browser, { time });
    await waitForApp(page, server.url);
    await register(page, { name: "K", gender: "female", lang: "en" });
    await page.evaluate(() => window.__wari.startYatra("char-dham"));
    await page.waitForSelector('[data-testid="map-svg"]');
    await page.waitForTimeout(250);
    const fill = await page.evaluate(() => {
      const stop = document.querySelector('[data-testid="map-svg"] linearGradient#skyGrad stop');
      return stop ? stop.getAttribute("stop-color") : null;
    });
    check(fill === expected, `${time}: rendered map sky gradient starts with ${expected} (got ${fill})`);
    check(problems.length === 0, `${time}: no console errors/warnings: ${problems.join(" | ")}`);
    await context.close();
  }
  const passed = checks.filter((c) => c[0]).length;
  report("time of day (morning, day, evening)", passed === checks.length, `${passed}/${checks.length} checks`);
  for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
} finally {
  await browser.close();
  server.stop();
}
if (failed) { console.log(`TIME TESTS FAILED: ${failed}`); process.exit(1); }
console.log("TIME TESTS PASSED");
