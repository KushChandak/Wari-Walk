// Back button test on every screen (visible button + browser Back), including the
// all-yatras list. Same position and style everywhere; no Back button on tab roots.
import { startStatic, launchBrowser, newPage, waitForApp, register, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;
const checks = [];
const check = (cond, msg) => { checks.push([!!cond, msg]); if (!cond) failed++; };

try {
  const { context, page, problems } = await newPage(browser);
  await waitForApp(page, server.url);
  await page.waitForSelector('[data-testid="name-input"]');
  check((await page.locator('[data-testid="back-btn"]').count()) === 0, "registration (first screen) has no Back button");
  await register(page, { name: "Kush", gender: "female", lang: "en" });
  check((await page.locator('[data-testid="back-btn"]').count()) === 0, "yatras tab root has no Back button");

  const boxes = [];
  const visit = async (open, screenSel, expectedBack, label) => {
    await open();
    await page.waitForSelector(screenSel);
    await page.waitForTimeout(80);
    check((await page.locator('[data-testid="back-btn"]').count()) === 1, `${label}: has one Back button`);
    boxes.push(await page.locator('[data-testid="back-btn"]').boundingBox());
    await page.click('[data-testid="back-btn"]');
    await page.waitForSelector(expectedBack);
    check(true, `${label}: Back button returns to ${expectedBack}`);
  };
  await visit(async () => page.click('[data-testid="yatra-card-char-dham"]'), '[data-testid="screen-yatra-details"]', '[data-testid="screen-yatras"]', "yatra details");
  await visit(async () => { await page.click('[data-testid="tab-2"]'); await page.waitForSelector('[data-testid="dindi-member-you"]'); await page.click('[data-testid="dindi-member-you"]'); }, '[data-testid="screen-profile"]', '[data-testid="dindi-member-you"]', "profile");
  await visit(async () => { await page.click('[data-testid="tab-2"]'); await page.waitForSelector('[data-testid="dindi-member-you"]'); await page.click('[data-testid="dindi-member-you"]'); await page.waitForSelector('[data-testid="screen-profile"]'); await page.click('[data-testid="open-settings"]'); }, '[data-testid="screen-settings"]', '[data-testid="screen-profile"]', "settings");
  check(boxes.every((b) => b && Math.abs(b.x - boxes[0].x) < 1 && b.height >= 40), "Back button has the same position and size on every screen");

  // story sheet has a Back button
  await page.evaluate(() => { window.__wari.goHome(); window.__wari.startYatra("char-dham"); });
  await page.click('[data-testid="tab-0"]');
  await page.waitForSelector('[data-testid="map-svg"]');
  await page.click('[data-testid="tab-1"]');
  await page.waitForSelector('[data-testid="story-stop-0"]');
  await page.click('[data-testid="story-stop-0"]');
  await page.waitForSelector('[data-testid="story-sheet"]');
  check(await page.isVisible('[data-testid="story-sheet"] [data-testid="back-btn"]'), "story sheet has a Back button");
  await page.click('[data-testid="story-sheet"] [data-testid="back-btn"]');
  await page.waitForTimeout(250);
  check(!(await page.isVisible('[data-testid="story-sheet"]')), "story sheet Back button closes the story");
  await page.click('[data-testid="tab-0"]');
  await page.waitForSelector('[data-testid="map-svg"]');

  // browser Back follows the same behaviour
  await page.evaluate(() => window.__wari.go("yatras"));
  await page.waitForSelector('[data-testid="screen-yatras"]');
  await page.click('[data-testid="yatra-card-kedarnath"]');
  await page.waitForSelector('[data-testid="screen-yatra-details"]');
  await page.goBack();
  await page.waitForSelector('[data-testid="screen-yatras"]');
  check(true, "browser Back: yatra details -> yatras list");
  await page.goBack();
  await page.waitForSelector('[data-testid="map-svg"]');
  check(true, "browser Back: yatras list -> home map");
  await page.click('[data-testid="tab-2"]');
  await page.waitForSelector('[data-testid="dindi-member-you"]');
  await page.click('[data-testid="dindi-member-you"]');
  await page.waitForSelector('[data-testid="screen-profile"]');
  await page.click('[data-testid="open-settings"]');
  await page.waitForSelector('[data-testid="screen-settings"]');
  await page.goBack();
  await page.waitForSelector('[data-testid="screen-profile"]');
  check(true, "browser Back: settings -> profile");
  await page.goBack();
  await page.waitForSelector('[data-testid="dindi-member-you"]');
  check(true, "browser Back: profile -> Dindi tab");
  check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));
  const passed = checks.filter((c) => c[0]).length;
  report("back buttons (all screens + browser back)", passed === checks.length, `${passed}/${checks.length} checks`);
  for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
  await context.close();
} finally {
  await browser.close();
  server.stop();
}
if (failed) { console.log(`BACK TESTS FAILED: ${failed}`); process.exit(1); }
console.log("BACK TESTS PASSED");
