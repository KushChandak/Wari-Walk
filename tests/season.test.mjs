// Season test for Char Dham with mocked dates (May, August, October, January),
// plus boundaries, manual override, non-season yatras and the UI season badge.
import { startStatic, launchBrowser, newPage, waitForApp, register, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;
const checks = [];
const check = (cond, msg) => { checks.push([!!cond, msg]); if (!cond) failed++; };

const CASES = [
  { date: "2026-05-15T10:00:00", season: "summer", snowLine: 0.16, snowAmount: 0.35, rain: 0, mist: 0.05, cloud: 0.15, golden: 0, frozen: 0, bareTrees: 0, riverWidth: 1.0 },
  { date: "2026-08-15T10:00:00", season: "monsoon", snowLine: 0.12, snowAmount: 0.25, rain: 0.8, mist: 0.45, cloud: 0.7, golden: 0, frozen: 0, bareTrees: 0, riverWidth: 1.25 },
  { date: "2026-10-15T10:00:00", season: "autumn", snowLine: 0.24, snowAmount: 0.6, rain: 0, mist: 0.12, cloud: 0.2, golden: 0.45, frozen: 0, bareTrees: 0.1, riverWidth: 0.95 },
  { date: "2026-01-15T10:00:00", season: "winter", snowLine: 0.62, snowAmount: 1.0, rain: 0, mist: 0.2, cloud: 0.3, golden: 0, frozen: 0.85, bareTrees: 0.85, riverWidth: 0.8 },
];

try {
  for (const c of CASES) {
    const { context, page, problems } = await newPage(browser, { time: c.date });
    await waitForApp(page, server.url);
    const st = await page.evaluate(() => window.__wari.getSeasonState("char-dham"));
    check(st.active === true && st.season === c.season && st.source === "date", `${c.date}: season ${st.season} === ${c.season}`);
    for (const k of ["snowLine", "snowAmount", "rain", "mist", "cloud", "golden", "frozen", "bareTrees", "riverWidth"]) check(st.params[k] === c[k], `${c.season}: ${k} = ${st.params[k]} (expected ${c[k]})`);
    const other = await page.evaluate(() => ({ k: window.__wari.getSeasonState("kedarnath"), p: window.__wari.getSeasonState("pandharpur") }));
    check(other.k.active === false && other.p.active === false, `${c.date}: Kedarnath and Pandharpur have no season layer`);
    check(problems.length === 0, `${c.date}: no console errors/warnings: ${problems.join(" | ")}`);
    await context.close();
  }

  {
    const { context, page, problems } = await newPage(browser, { time: "2026-05-15T10:00:00" });
    await waitForApp(page, server.url);
    const out = await page.evaluate(() => {
      const s = (iso) => window.__wari.getSeasonAt(new Date(iso), "char-dham");
      const seasons = { apr30: s("2026-04-30T10:00:00").season, may1: s("2026-05-01T10:00:00").season, jun30: s("2026-06-30T10:00:00").season, jul1: s("2026-07-01T10:00:00").season, sep30: s("2026-09-30T10:00:00").season, oct1: s("2026-10-01T10:00:00").season, nov10: s("2026-11-10T10:00:00").season, nov20: s("2026-11-20T10:00:00").season };
      window.__wari.store.setSetting("followSeason", false, true);
      window.__wari.store.setSetting("manualSeason", "winter", true);
      const manual = window.__wari.getSeasonState("char-dham");
      window.__wari.store.setSetting("followSeason", true, true);
      return { seasons, params: window.__wari.SEASON_PARAMS, manual };
    });
    check(out.seasons.apr30 === "winter" && out.seasons.may1 === "summer", "Apr 30 winter, May 1 summer");
    check(out.seasons.jun30 === "summer" && out.seasons.jul1 === "monsoon", "Jun 30 summer, Jul 1 monsoon");
    check(out.seasons.sep30 === "monsoon" && out.seasons.oct1 === "autumn", "Sep 30 monsoon, Oct 1 autumn");
    check(out.seasons.nov10 === "autumn" && out.seasons.nov20 === "winter", "Nov 10 autumn, Nov 20 winter");
    check(out.params.winter.snowLine > out.params.autumn.snowLine && out.params.autumn.snowLine > out.params.summer.snowLine && out.params.summer.snowLine > out.params.monsoon.snowLine, "higher snow line in colder seasons (more snow)");
    check(out.params.monsoon.rain > 0 && out.params.summer.rain === 0 && out.params.winter.rain === 0, "rain only in monsoon");
    check(out.manual.season === "winter" && out.manual.source === "manual" && out.manual.params.frozen === 0.85, "manual season override works when follow-season is off");
    check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));
    await context.close();
  }

  {
    const { context, page, problems } = await newPage(browser, { time: "2026-08-15T10:00:00" });
    await waitForApp(page, server.url);
    await register(page, { name: "K", gender: "female", lang: "en" });
    await page.evaluate(() => window.__wari.startYatra("char-dham"));
    await page.waitForSelector('[data-testid="map-svg"]');
    await page.waitForTimeout(250);
    check((await page.textContent('[data-testid="season-badge"]')) === "Season: Monsoon", "map card shows Season: Monsoon in August");
    await page.click('[data-testid="open-settings"]');
    await page.waitForSelector('[data-testid="screen-settings"]');
    check((await page.textContent('[data-testid="season-current"]')).includes("Monsoon"), "settings shows the current real season");
    check(await page.isDisabled('[data-testid="season-winter"]'), "manual season buttons disabled while following the real season");
    await page.click('[data-testid="toggle-follow-season"]');
    check(!(await page.isDisabled('[data-testid="season-winter"]')), "manual season buttons enabled after turning follow-season off");
    await page.click('[data-testid="season-winter"]');
    check((await page.textContent('[data-testid="season-current"]')).includes("Winter"), "manual picker switches to Winter");
    await page.click('[data-testid="back-btn"]');
    await page.waitForSelector('[data-testid="map-svg"]');
    await page.waitForTimeout(250);
    check((await page.textContent('[data-testid="season-badge"]')) === "Season: Winter", "map card follows the manual season override");
    check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));
    await context.close();
  }
  const passed = checks.filter((c) => c[0]).length;
  report("seasons (May, August, October, January)", passed === checks.length, `${passed}/${checks.length} checks`);
  for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
} finally {
  await browser.close();
  server.stop();
}
if (failed) { console.log(`SEASON TESTS FAILED: ${failed}`); process.exit(1); }
console.log("SEASON TESTS PASSED");
