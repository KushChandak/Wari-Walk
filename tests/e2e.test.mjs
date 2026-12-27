// End-to-end yatra tests for every yatra: start -> walk to finish -> chime -> End Yatra
// -> profile totals -> other yatras unlocked. Plus locking, ending early, reload,
// starting twice, zero-step end, corrupted storage and legacy migration.
import { startStatic, launchBrowser, newPage, waitForApp, register, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;

function makeChecker(name) {
  const checks = [];
  const check = (cond, msg) => { checks.push([!!cond, msg]); if (!cond) failed++; };
  const finish = (problems) => {
    check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));
    const passed = checks.filter((c) => c[0]).length;
    report(name, passed === checks.length, `${passed}/${checks.length} checks`);
    for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
  };
  return { check, finish };
}

async function startViaUI(page, id) {
  await page.waitForSelector('[data-testid="screen-yatras"]');
  await page.click(`[data-testid="yatra-card-${id}"]`);
  await page.waitForSelector('[data-testid="screen-yatra-details"]');
  await page.click('[data-testid="start-yatra-btn"]');
  await page.waitForSelector('[data-testid="start-modal"]');
  await page.click('[data-testid="modal-confirm"]');
  await page.waitForSelector('[data-testid="map-svg"]');
  await page.waitForTimeout(250);
}
async function closeSheet(page) {
  if (await page.isVisible('[data-testid="story-sheet"]')) {
    await page.click('[data-testid="story-sheet"] [data-testid="back-btn"]');
    await page.waitForTimeout(250);
  }
  if (await page.isVisible('[data-testid="recap-back"]')) {
    await page.click('[data-testid="recap-back"]');
    await page.waitForTimeout(200);
  }
  if (await page.isVisible('[data-testid="checkin-modal"]')) {
    await page.click('[data-testid="checkin-later"]');
    await page.waitForTimeout(150);
  }
}
async function endViaUI(page) {
  await page.click('[data-testid="end-yatra-btn"]');
  await page.waitForSelector('[data-testid="end-modal"]');
  await page.click('[data-testid="modal-confirm"]');
  await page.waitForSelector('[data-testid="screen-yatras"]');
}
async function openProfile(page) {
  await page.click('[data-testid="tab-2"]');
  await page.waitForSelector('[data-testid="dindi-member-you"]');
  await page.click('[data-testid="dindi-member-you"]');
  await page.waitForSelector('[data-testid="screen-profile"]');
}

try {
  // ---------- A. every yatra ----------
  for (const id of ["pandharpur", "kedarnath", "char-dham"]) {
    const { context, page, problems } = await newPage(browser);
    const { check, finish } = makeChecker(`e2e full yatra ${id}`);
    await waitForApp(page, server.url);
    await register(page, { name: "Kush", gender: "female", lang: "en" });
    await startViaUI(page, id);
    const yatra = await page.evaluate((yid) => { const y = window.__wari.yatras[yid]; return { endKm: y.endKm, kmPerStep: y.kmPerStep, titleKey: y.titleKey }; }, id);
    const title = await page.evaluate(() => window.__wari.getState().active.yatraId);
    check(title === id, "active yatra is " + id);
    await page.evaluate(() => window.__wari.addSteps(100));
    await page.waitForTimeout(150);
    check((await page.evaluate(() => window.__wari.getState().active.steps)) === 100, "steps are added to the active yatra");
    const remaining = Math.ceil(yatra.endKm / yatra.kmPerStep) - 100;
    await page.evaluate((n) => window.__wari.addSteps(n), remaining);
    await page.waitForTimeout(300);
    await closeSheet(page);
    const atFinish = await page.evaluate(() => ({ active: window.__wari.getState().active, chime: window.__wari.getChimeCount() }));
    check(atFinish.active.reachedEnd === true && atFinish.active.km === yatra.endKm, "reachedEnd and km = endKm at the finish");
    check(atFinish.chime === 1, "completion chime triggered once (got " + atFinish.chime + ")");
    check(await page.isVisible('[data-testid="open-recap"]'), "recap button is shown after finishing");
    await page.evaluate(() => window.__wari.addSteps(5000));
    await page.waitForTimeout(150);
    await closeSheet(page);
    const extra = await page.evaluate(() => ({ km: window.__wari.getState().active.km, chime: window.__wari.getChimeCount() }));
    check(extra.km === yatra.endKm && extra.chime === 1, "extra steps keep the walker at the finish and do not replay the chime");
    await endViaUI(page);
    const afterEnd = await page.evaluate(() => ({ active: window.__wari.getState().active, totals: window.__wari.totals(), completed: window.__wari.completed().length, history: window.__wari.getState().history.map((h) => ({ yatraId: h.yatraId, status: h.status })) }));
    check(afterEnd.active === null, "active yatra cleared after End Yatra");
    check(afterEnd.completed === 1 && afterEnd.history[0].status === "completed", "yatra saved as completed");
    check(afterEnd.totals.steps === 100 + remaining + 5000, "total steps = walked steps (" + afterEnd.totals.steps + ")");
    check(afterEnd.totals.km === yatra.endKm, "total km = yatra distance (" + afterEnd.totals.km + ")");
    await openProfile(page);
    check((await page.textContent('[data-testid="profile-total-steps"]')) === String(100 + remaining + 5000), "profile total steps updated");
    check((await page.textContent('[data-testid="profile-completed-count"]')) === "1", "profile completed count = 1");
    const listText = await page.textContent('[data-testid="profile-completed-list"]');
    check(listText.length > 5 && listText.includes("✓"), "profile completed list shows the yatra (" + listText.slice(0, 40) + ")");
    await page.click('[data-testid="back-btn"]');
    await page.waitForSelector('[data-testid="dindi-member-you"]');
    await page.click('[data-testid="tab-0"]');
    await page.waitForSelector('[data-testid="screen-yatras"]');
    for (const other of ["pandharpur", "kedarnath", "char-dham"]) check(!(await page.isVisible(`[data-testid="lock-${other}"]`)), `${other} is unlocked after ending`);
    check((await page.textContent(`[data-testid="status-${id}"]`)).includes("Completed"), "completed badge on " + id);
    finish(problems);
    await context.close();
  }

  // ---------- B. locking + ending early + zero steps ----------
  {
    const { context, page, problems } = await newPage(browser);
    const { check, finish } = makeChecker("e2e locking + end early");
    await waitForApp(page, server.url);
    await register(page, { name: "Kush", gender: "female", lang: "en" });
    await startViaUI(page, "char-dham");
    await page.evaluate(() => window.__wari.go("yatras"));
    await page.waitForSelector('[data-testid="screen-yatras"]');
    check(await page.isVisible('[data-testid="lock-kedarnath"]'), "kedarnath shows a lock icon while char-dham is active");
    check(await page.isVisible('[data-testid="lock-pandharpur"]'), "pandharpur shows a lock icon while char-dham is active");
    check((await page.textContent('[data-testid="lock-text-kedarnath"]')).includes("End your current yatra to start another"), "lock text shown");
    check((await page.textContent('[data-testid="status-char-dham"]')).includes("In progress"), "active yatra marked In progress");
    check(!(await page.isVisible('[data-testid="lock-char-dham"]')), "active yatra is not locked");
    await page.click('[data-testid="yatra-card-kedarnath"]');
    await page.waitForSelector('[data-testid="screen-yatra-details"]');
    check(await page.isVisible('[data-testid="details-locked"]'), "locked yatra details show the lock message");
    check(await page.isDisabled('[data-testid="start-yatra-btn"]'), "locked yatra Start button is disabled");
    await page.click('[data-testid="back-btn"]');
    await page.waitForSelector('[data-testid="screen-yatras"]');
    await page.click('[data-testid="back-btn"]');
    await page.waitForSelector('[data-testid="map-svg"]');
    await endViaUI(page);
    const early = await page.evaluate(() => ({ active: window.__wari.getState().active, history: window.__wari.getState().history.map((h) => ({ status: h.status, steps: h.steps, km: h.km })), completed: window.__wari.completed().length, totals: window.__wari.totals() }));
    check(early.active === null, "active cleared after ending with 0 steps");
    check(early.history.length === 1 && early.history[0].status === "ended-early" && early.history[0].steps === 0, "0-step yatra saved as ended-early");
    check(early.completed === 0 && early.totals.steps === 0 && early.totals.km === 0, "ended-early is not counted as completed and totals stay 0");
    await page.waitForSelector('[data-testid="screen-yatras"]');
    check(!(await page.isVisible('[data-testid="lock-kedarnath"]')), "kedarnath unlocked after ending char-dham");
    check((await page.textContent('[data-testid="status-kedarnath"]')).includes("Available"), "kedarnath marked Available");
    await page.click('[data-testid="yatra-card-kedarnath"]');
    await page.waitForSelector('[data-testid="screen-yatra-details"]');
    check(!(await page.isDisabled('[data-testid="start-yatra-btn"]')), "kedarnath Start button enabled after ending");
    finish(problems);
    await context.close();
  }

  // ---------- C. reload mid-yatra ----------
  {
    const { context, page, problems } = await newPage(browser);
    const { check, finish } = makeChecker("e2e reload mid-yatra");
    await waitForApp(page, server.url);
    await register(page, { name: "Kush", gender: "female", lang: "en" });
    await startViaUI(page, "pandharpur");
    await page.evaluate(() => window.__wari.addSteps(100));
    await page.waitForTimeout(150);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__wariReady === true);
    await page.waitForSelector('[data-testid="map-svg"]');
    const restored = await page.evaluate(() => window.__wari.getState().active);
    check(restored && restored.yatraId === "pandharpur" && restored.steps === 100, "active yatra and steps restored after reload");
    finish(problems);
    await context.close();
  }

  // ---------- D. edge cases ----------
  {
    const { context, page, problems } = await newPage(browser);
    const { check, finish } = makeChecker("e2e edge cases");
    await waitForApp(page, server.url);
    await register(page, { name: "Kush", gender: "female", lang: "en" });
    await startViaUI(page, "char-dham");
    const twice = await page.evaluate(() => window.__wari.startYatra("kedarnath"));
    check(twice.ok === false && twice.reason === "active", "starting a second yatra while active is refused");
    check((await page.evaluate(() => window.__wari.getState().active.yatraId)) === "char-dham", "active yatra unchanged after refused start");
    await page.evaluate(() => window.__wari.addSteps(100));
    await page.waitForTimeout(150);
    await openProfile(page);
    check((await page.textContent('[data-testid="profile-total-steps"]')) === "100", "profile totals include the active yatra");
    check((await page.textContent('[data-testid="profile-completed-count"]')) === "0", "active yatra not counted as completed");
    await page.click('[data-testid="back-btn"]');
    await page.waitForSelector('[data-testid="dindi-member-you"]');
    await page.click('[data-testid="tab-0"]');
    await page.waitForSelector('[data-testid="map-svg"]');
    await endViaUI(page);
    await startViaUI(page, "kedarnath");
    await page.evaluate(() => window.__wari.addSteps(100));
    await page.waitForTimeout(150);
    await openProfile(page);
    check((await page.textContent('[data-testid="profile-total-steps"]')) === "200", "totals = past yatras + current yatra");
    check((await page.textContent('[data-testid="profile-completed-count"]')) === "0", "ended-early + active = 0 completed");
    finish(problems);
    await context.close();
  }
  {
    const { context, page, problems } = await newPage(browser, { storage: { "wari-walk/app": "{not valid json" } });
    const { check, finish } = makeChecker("e2e corrupted storage");
    await waitForApp(page, server.url);
    await page.waitForSelector('[data-testid="name-input"]');
    check(true, "corrupted storage falls back to registration without crashing");
    const backup = await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("wari-walk/app/corrupt/")));
    check(backup, "corrupted data is backed up, not silently lost");
    finish(problems);
    await context.close();
  }
  {
    // legacy Wari Walk storage: setup + per-yatra step totals
    const storage = { "wari-walk/setup": JSON.stringify({ done: true, lang: "hi", pilgrimage: "kedarnath", startDates: { kedarnath: "2026-12-20" } }), "wari-walk/steps/kedarnath": JSON.stringify({ date: "2026-12-25", todaySteps: 500, totalSteps: 50000 }), "wari-walk/steps": JSON.stringify({ date: "2026-12-25", todaySteps: 100, totalSteps: 10000 }) };
    const { context, page, problems } = await newPage(browser, { storage });
    const { check, finish } = makeChecker("e2e legacy migration");
    await waitForApp(page, server.url);
    await page.waitForSelector('[data-testid="name-input"]');
    const st = await page.evaluate(() => window.__wari.getState());
    check(st.profile.lang === "hi", "legacy language migrated");
    check(st.active && st.active.yatraId === "kedarnath" && st.active.steps === 50000, "legacy active yatra steps migrated");
    check(st.history.length === 1 && st.history[0].yatraId === "pandharpur" && st.history[0].steps === 10000, "legacy other-yatra steps kept in history");
    check(st.registrationDone === false, "new registration is shown once for existing users");
    finish(problems);
    await context.close();
  }
} finally {
  await browser.close();
  server.stop();
}
if (failed) { console.log(`E2E FAILED: ${failed} check(s)`); process.exit(1); }
console.log("E2E TESTS PASSED");
