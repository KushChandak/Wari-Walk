// Map validator: checks every yatra map against the placement rules (arches, bridges,
// overlaps, water/path/mountain rules, waypoint coverage). Run: node tests/map-validator.mjs
import { startStatic, launchBrowser, newPage, waitForApp, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;
try {
  const { page, problems } = await newPage(browser);
  await waitForApp(page, server.url);
  const results = await page.evaluate(() => ["pandharpur", "kedarnath", "char-dham"].map((id) => ({ id, violations: window.__wari.validate(id) })));
  for (const r of results) {
    const ok = r.violations.length === 0 && problems.length === 0;
    if (!ok) failed++;
    report(`map-validator ${r.id}`, ok, `${r.violations.length} violation(s)${problems.length ? " | console: " + problems.join(" | ") : ""}`);
    for (const v of r.violations) console.log(`   [${v.rule}] ${v.id}: ${v.message}`);
  }
} finally {
  await browser.close();
  server.stop();
}
if (failed) process.exit(1);
console.log("MAP VALIDATOR PASSED");
