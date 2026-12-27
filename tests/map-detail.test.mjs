// Map detail test: temple photo shrines, distance labels, walker on the path,
// real snow cover, animated water, today's steps bar, profile today box and
// centered Listen button.
import { startStatic, launchBrowser, newPage, waitForApp, register, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;
const checks = [];
const check = (cond, msg) => { checks.push([!!cond, msg]); if (!cond) failed++; };

async function closeModals(page) {
  if (await page.isVisible('[data-testid="story-sheet"]')) { await page.click('[data-testid="story-sheet"] [data-testid="back-btn"]'); await page.waitForTimeout(150); }
  if (await page.isVisible('[data-testid="recap-back"]')) { await page.click('[data-testid="recap-back"]'); await page.waitForTimeout(150); }
  if (await page.isVisible('[data-testid="checkin-modal"]')) { await page.click('[data-testid="checkin-later"]'); await page.waitForTimeout(150); }
}

try {
  const { context, page, problems } = await newPage(browser, { time: "2026-05-15T13:00:00" });
  await waitForApp(page, server.url);
  await register(page, { name: "Kush", gender: "female", lang: "en" });

  // today's steps box on the yatras tab
  check(await page.isVisible('[data-testid="today-steps-box"]'), "today's steps box is visible on the yatras tab");
  check((await page.textContent('[data-testid="today-steps-box"]')).includes("0"), "today's steps box starts at 0");

  for (const id of ["pandharpur", "kedarnath", "char-dham"]) {
    await page.evaluate((yid) => window.__wari.startYatra(yid), id);
    await page.waitForSelector('[data-testid="map-svg"]');
    await page.waitForTimeout(350);
    await closeModals(page);

    const data = await page.evaluate((yid) => {
      const y = window.__wari.mapYatras[yid];
      const shrines = y.map.objects.filter((o) => o.type === "shrine");
      const shrineDist = shrines.map((s) => {
        const wp = y.waypoints.find((w) => w.id === s.id.replace(/^shrine-/, ""));
        return wp ? Math.hypot(s.x - wp.x, s.y - wp.y) : 9999;
      });
      const svg = document.querySelector('[data-testid="map-svg"]');
      const imgs = Array.from(svg.querySelectorAll("image")).map((im) => im.getAttribute("href") || "");
      const texts = Array.from(svg.querySelectorAll("text")).map((t) => t.textContent);
      const snowGround = svg.querySelectorAll('polygon[fill="#F2F6F9"]').length;
      const snowCaps = svg.querySelectorAll('polygon[fill="#F8FBFD"]').length;
      const snowPatches = svg.querySelectorAll('ellipse[fill="#F2F6F9"]').length;
      const walkerG = Array.from(svg.querySelectorAll("g")).find((g) => Array.from(g.querySelectorAll("image")).some((im) => (im.getAttribute("href") || "").includes("walker")));
      const wt = walkerG ? walkerG.getAttribute("transform") : "";
      const wm = wt.match(/translate\(([-\d.]+), ([-\d.]+)\)/);
      const paths = Array.from(svg.querySelectorAll("path")).map((p) => p.getAttribute("d") || "");
      const mainD = paths.sort((a, b) => b.split("L").length - a.split("L").length)[0] || "";
      const pts = mainD.split(/[ML]/).filter(Boolean).map((s) => s.trim().split(" ").map(Number));
      let dist = Infinity;
      if (wm && pts.length > 1) {
        const x = +wm[1], y = +wm[2];
        for (let i = 0; i < pts.length - 1; i++) {
          const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
          const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
          let u = l2 ? ((x - ax) * vx + (y - ay) * vy) / l2 : 0;
          u = Math.max(0, Math.min(1, u));
          dist = Math.min(dist, Math.hypot(x - (ax + vx * u), y - (ay + vy * u)));
        }
      }
      const wpErr = y.waypoints.map((wp) => { const p = window.__wari.getWalker(yid, wp.km); return Math.hypot(p.x - wp.x, p.y - wp.y); });
      return { shrineCount: shrines.length, maxShrineDist: Math.max(...shrineDist), templeImgs: imgs.filter((h) => h.includes("/temples/")).length, texts, snowGround, snowCaps, snowPatches, walkerDist: dist, maxWpErr: Math.max(...wpErr), waypointCount: y.waypoints.length };
    }, id);

    const expectedShrines = id === "pandharpur" ? 3 : id === "kedarnath" ? 7 : 9;
    check(data.shrineCount === expectedShrines, `${id}: ${expectedShrines} temple photo shrines placed`);
    check(data.maxShrineDist <= 160, `${id}: every shrine is next to its waypoint (max ${data.maxShrineDist.toFixed(0)}px)`);
    check(data.templeImgs >= 1, `${id}: temple photos render on the map`);
    check(data.texts.length === data.waypointCount && data.texts.every((t) => t.includes("km")), `${id}: every place label shows a distance in km`);
    check(data.walkerDist < 0.05, `${id}: rendered walker is on the path (${data.walkerDist.toFixed(3)}px)`);
    check(data.maxWpErr < 0.01, `${id}: walker reaches every waypoint exactly (${data.maxWpErr.toFixed(4)}px)`);
    if (id === "pandharpur") {
      check(data.snowGround === 0 && data.snowPatches === 0, "pandharpur: no snow on the Deccan map");
    } else {
      check(data.snowGround >= 1, `${id}: solid snowfield on the ground`);
      check(data.snowCaps >= 1, `${id}: snow caps on the mountains`);
      check(data.snowPatches >= 20, `${id}: snow patches in the transition zone (${data.snowPatches})`);
    }

    // water animation moves smoothly
    const water = await page.evaluate(async () => {
      const svg = document.querySelector('[data-testid="map-svg"]');
      const el = Array.from(svg.querySelectorAll("path")).find((p) => (p.getAttribute("stroke-dasharray") || "") === "22 46");
      if (!el) return null;
      const a = parseFloat(el.getAttribute("stroke-dashoffset") || "0");
      await new Promise((r) => setTimeout(r, 180));
      const b = parseFloat(el.getAttribute("stroke-dashoffset") || "0");
      return { a, b, delta: Math.abs(b - a) };
    });
    check(water && water.delta > 0.5 && water.delta < 8, `${id}: river highlight animates smoothly (${water ? water.delta.toFixed(2) : "missing"}px in 180ms)`);

    // today's steps box on map, stories and dindi
    check(await page.isVisible('[data-testid="today-steps-box"]'), `${id}: today's steps box visible on the map`);
    await page.click('[data-testid="tab-1"]');
    await page.waitForSelector('[data-testid="story-stop-0"]');
    check(await page.isVisible('[data-testid="today-steps-box"]'), `${id}: today's steps box visible on stories`);
    await page.click('[data-testid="tab-2"]');
    await page.waitForSelector('[data-testid="dindi-member-you"]');
    check(await page.isVisible('[data-testid="today-steps-box"]'), `${id}: today's steps box visible on Dindi`);

    // profile today box
    await page.click('[data-testid="dindi-member-you"]');
    await page.waitForSelector('[data-testid="screen-profile"]');
    check(await page.isVisible('[data-testid="today-steps-box"]'), `${id}: today's steps box visible on profile`);
    check(await page.isVisible('[data-testid="profile-today-steps"]'), `${id}: profile shows steps today`);
    check(await page.isVisible('[data-testid="profile-today-km"]'), `${id}: profile shows distance today`);
    await page.click('[data-testid="open-settings"]');
    await page.waitForSelector('[data-testid="screen-settings"]');
    check(await page.isVisible('[data-testid="today-steps-box"]'), `${id}: today's steps box visible on settings`);
    await page.click('[data-testid="back-btn"]');
    await page.waitForSelector('[data-testid="screen-profile"]');
    await page.click('[data-testid="back-btn"]');
    await page.waitForSelector('[data-testid="dindi-member-you"]');
    await page.click('[data-testid="tab-0"]');
    await page.waitForSelector('[data-testid="map-svg"]');

    // Listen button centered (Char Dham story 0 is TTS)
    if (id === "char-dham") {
      await page.click('[data-testid="tab-1"]');
      await page.waitForSelector('[data-testid="story-stop-0"]');
      await page.click('[data-testid="story-stop-0"]');
      await page.waitForSelector('[data-testid="tts-play"]');
      const center = await page.evaluate(() => {
        const btn = document.querySelector('[data-testid="tts-play"]');
        const txt = btn.querySelector("div") || btn;
        const b = btn.getBoundingClientRect(), t = txt.getBoundingClientRect();
        return { dx: Math.abs((b.left + b.right) / 2 - (t.left + t.right) / 2), dy: Math.abs((b.top + b.bottom) / 2 - (t.top + t.bottom) / 2) };
      });
      check(center.dx < 2 && center.dy < 2, `Listen button text is centered (dx ${center.dx.toFixed(1)}, dy ${center.dy.toFixed(1)})`);
      await closeModals(page);
      await page.click('[data-testid="tab-0"]');
      await page.waitForSelector('[data-testid="map-svg"]');
    }

    // today's steps update with active steps
    await page.evaluate(() => window.__wari.addSteps(100));
    await page.waitForTimeout(150);
    await closeModals(page);
    const boxText = await page.textContent('[data-testid="today-steps-box"]');
    check(boxText.includes("100"), `${id}: today's steps box shows 100 steps after walking`);
    await page.click('[data-testid="tab-2"]');
    await page.waitForSelector('[data-testid="dindi-member-you"]');
    await page.click('[data-testid="dindi-member-you"]');
    await page.waitForSelector('[data-testid="screen-profile"]');
    check((await page.textContent('[data-testid="profile-today-steps"]')) === "100", `${id}: profile today steps = 100`);
    check((await page.textContent('[data-testid="profile-today-km"]')).includes("0.1"), `${id}: profile today distance = 0.1 km`);
    await page.click('[data-testid="back-btn"]');
    await page.waitForSelector('[data-testid="dindi-member-you"]');
    await page.click('[data-testid="tab-0"]');
    await page.waitForSelector('[data-testid="map-svg"]');

    await page.click('[data-testid="end-yatra-btn"]');
    await page.waitForSelector('[data-testid="end-modal"]');
    await page.click('[data-testid="modal-confirm"]');
    await page.waitForSelector('[data-testid="screen-yatras"]');
  }

  check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));
  const passed = checks.filter((c) => c[0]).length;
  report("map details (temples, snow, path, labels, steps, listen)", passed === checks.length, `${passed}/${checks.length} checks`);
  for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
  await context.close();
} finally {
  await browser.close();
  server.stop();
}
if (failed) { console.log(`MAP DETAIL TESTS FAILED: ${failed}`); process.exit(1); }
console.log("MAP DETAIL TESTS PASSED");
