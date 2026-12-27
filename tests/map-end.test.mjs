// Map end test: camera and walker beyond the map end and past the start.
// Asserts camera clamp values, a single rendered segment (no tiles/mirror/repeat)
// and that the margins show a calm fade, not repeated or inverted map content.
import { startStatic, launchBrowser, newPage, waitForApp, register, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;
try {
  for (const id of ["pandharpur", "kedarnath", "char-dham"]) {
    const { context, page, problems } = await newPage(browser, { time: "2026-05-15T13:00:00" });
    await waitForApp(page, server.url);
    await register(page, { name: "Kush", gender: "female", lang: "en" });
    await page.evaluate((yid) => window.__wari.startYatra(yid), id);
    await page.waitForSelector('[data-testid="map-svg"]');
    await page.waitForTimeout(300);
    const out = await page.evaluate(async () => {
      const m = window.__wari.map;
      const wait = () => new Promise((r) => setTimeout(r, 120));
      const info = {};
      m.setCamera(-99999); await wait();
      info.endCam = m.getCamera(); info.endStats = m.getStats();
      const svg = document.querySelector('[data-testid="map-svg"]');
      info.endViewBox = svg.getAttribute("viewBox");
      info.svgCount = document.querySelectorAll("svg[data-testid='map-svg']").length;
      info.flipped = Array.from(document.querySelectorAll("svg [transform]")).filter((el) => /scale\([^)]*-1/.test(el.getAttribute("transform") || "")).length;
      m.setCamera(99999); await wait();
      info.startCam = m.getCamera(); info.startStats = m.getStats();
      info.startViewBox = svg.getAttribute("viewBox");
      // walker at the finish, camera pushed past the end
      const st = window.__wari.getState();
      const y = window.__wari.mapYatras[st.active.yatraId];
      window.__wari.addSteps(Math.ceil(y.endKm / y.kmPerStep) + 1000);
      await wait();
      m.setCamera(-99999); await wait();
      info.endCamAfterWalk = m.getCamera(); info.endStatsAfterWalk = m.getStats();
      info.active = window.__wari.getState().active;
      info.lastWp = y.waypoints[y.waypoints.length - 1];
      info.endKm = y.endKm;
      info.mapH = y.map.height;
      return info;
    });
    const checks = [];
    const check = (c, msg) => { checks.push([!!c, msg]); if (!c) failed++; };
    check(out.endCam.cameraY === -140 && out.endCam.min === -140, "camera clamps to -140 past the end");
    check(out.endCam.beyondEnd === true, "beyondEnd flag at the end");
    check(out.endStats.tilesRendered === 1 && out.endStats.segmentsRendered === 1, "exactly one map segment rendered");
    check(out.endStats.mirrored === false && out.endStats.repeated === false, "no mirror, no repeat");
    check(out.svgCount === 1 && out.flipped === 0, "one map SVG, no flipped copies");
    check(out.endViewBox === `0 -140 720 ${out.mapH + 280}`, "viewBox includes the calm sky margin past the end: " + out.endViewBox);
    check(out.startCam.cameraY === out.startCam.max && out.startCam.beyondStart === true, "camera clamps to max past the start");
    check(out.startViewBox === `0 -140 720 ${out.mapH + 280}`, "viewBox includes the start margin: " + out.startViewBox);
    check(out.startStats.tilesRendered === 1 && out.startStats.repeated === false && out.startStats.mirrored === false, "start margin stats");
    check(out.active.reachedEnd === true && out.active.km === out.endKm, "walker stops at the finish (km = endKm)");
    check(out.endCamAfterWalk.cameraY === -140 && out.endStatsAfterWalk.beyondEnd === true, "walker at finish + camera past end stays clamped");
    check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));
    const passed = checks.filter((c) => c[0]).length;
    report(`map-end ${id}`, passed === checks.length, `${passed}/${checks.length} checks`);
    for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
    await context.close();
  }
} finally {
  await browser.close();
  server.stop();
}
if (failed) process.exit(1);
console.log("MAP-END TESTS PASSED");
