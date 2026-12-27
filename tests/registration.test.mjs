// Registration test: every language changes the page text instantly, all 11 languages
// are listed in their own script, male and female avatars load (male has no flag),
// and the chosen language applies to the whole app and persists.
import { startStatic, launchBrowser, newPage, waitForApp, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;
const checks = [];
const check = (cond, msg) => { checks.push([!!cond, msg]); if (!cond) failed++; };
const LANGS = ["mr", "hi", "bn", "gu", "kn", "ml", "od", "pa", "ta", "te", "en"];
const NATIVE = { mr: "मराठी", hi: "हिन्दी", bn: "বাংলা", gu: "ગુજરાતી", kn: "ಕನ್ನಡ", ml: "മലയാളം", od: "ଓଡ଼ିଆ", pa: "ਪੰਜਾਬੀ", ta: "தமிழ்", te: "తెలుగు", en: "English" };

try {
  const { context, page, problems } = await newPage(browser);
  await waitForApp(page, server.url);
  await page.waitForSelector('[data-testid="name-input"]');

  // all 11 languages listed in native script
  await page.click('[data-testid="lang-dropdown"]');
  await page.waitForSelector('[data-testid="lang-option-en"]');
  const optionTexts = await page.locator('[data-testid^="lang-option-"]').allTextContents();
  check(optionTexts.length === 11, "language list shows 11 languages (got " + optionTexts.length + ")");
  for (const code of LANGS) check(optionTexts.some((t) => t.includes(NATIVE[code])), `language list contains ${NATIVE[code]} (${code})`);
  await page.click('[data-testid="lang-option-en"]');
  await page.waitForTimeout(150);
  let prev = await page.evaluate(() => document.body.innerText.split("\n")[0]);
  for (const code of LANGS) {
    await page.click('[data-testid="lang-dropdown"]');
    await page.waitForSelector(`[data-testid="lang-option-${code}"]`);
    await page.click(`[data-testid="lang-option-${code}"]`);
    await page.waitForTimeout(150);
    const title = await page.evaluate(() => document.body.innerText.split("\n")[0]);
    const dropdown = await page.textContent('[data-testid="lang-dropdown"]');
    check(title.length > 2 && title !== prev, `${code}: registration title changed ("${title}")`);
    check(dropdown.includes(NATIVE[code]), `${code}: dropdown shows the current selection in its own script`);
    prev = title;
  }
  check(prev === "Welcome to Wari Walk", "English title is correct (got " + prev + ")");

  // avatars
  check((await page.locator('[data-testid="gender-female"] img').count()) >= 1, "female avatar uses the existing PNG");
  const male = await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="gender-male"] svg');
    if (!svg) return null;
    return { viewBox: svg.getAttribute("viewBox"), flagPolygons: svg.querySelectorAll('polygon[fill="#E8871E"]').length, ellipses: svg.querySelectorAll("ellipse").length, rects: svg.querySelectorAll("rect").length };
  });
  check(male && male.viewBox === "0 0 171 420", "male avatar is drawn in the same 171x420 box");
  check(male && male.flagPolygons === 0, "male avatar has NO flag");
  check(male && male.ellipses >= 4 && male.rects >= 8, "male avatar draws head, hands, legs, kurta and arms hanging down");

  // register in Hindi, then switch to Tamil in Settings
  await page.click('[data-testid="lang-dropdown"]');
  await page.click('[data-testid="lang-option-hi"]');
  await page.waitForTimeout(150);
  await page.click('[data-testid="gender-male"]');
  await page.fill('[data-testid="name-input"]', "कुश");
  await page.click('[data-testid="register-continue"]');
  await page.waitForSelector('[data-testid="screen-yatras"]');
  check((await page.textContent('[data-testid="screen-yatras"]')).includes("यात्राएँ"), "yatras screen is in Hindi after registering in Hindi");
  await page.click('[data-testid="tab-2"]');
  await page.waitForSelector('[data-testid="dindi-member-you"]');
  check((await page.textContent('[data-testid="dindi-member-you"]')).includes("कुश"), "name shown in the Dindi You box");
  await page.click('[data-testid="dindi-member-you"]');
  await page.waitForSelector('[data-testid="screen-profile"]');
  await page.click('[data-testid="open-settings"]');
  await page.waitForSelector('[data-testid="screen-settings"]');
  await page.click('[data-testid="settings-lang-dropdown"]');
  await page.waitForSelector('[data-testid="settings-lang-ta"]');
  await page.click('[data-testid="settings-lang-ta"]');
  await page.waitForTimeout(200);
  const taTitle = await page.evaluate(() => document.body.innerText.split("\n").find((l) => l.length > 3));
  check(taTitle && taTitle !== "सेटिंग्स" && taTitle !== "Settings", "Settings language switch changes the app instantly (Tamil: " + taTitle + ")");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__wariReady === true);
  await page.waitForSelector('[data-testid="screen-yatras"]');
  await page.click('[data-testid="tab-2"]');
  await page.waitForSelector('[data-testid="dindi-member-you"]');
  await page.click('[data-testid="dindi-member-you"]');
  await page.waitForSelector('[data-testid="screen-profile"]');
  await page.click('[data-testid="open-settings"]');
  await page.waitForSelector('[data-testid="screen-settings"]');
  const st = await page.evaluate(() => window.__wari.getState());
  check(st.profile.lang === "ta" && st.profile.name === "कुश" && st.profile.gender === "male", "language, name and gender persist after reload");
  check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));
  const passed = checks.filter((c) => c[0]).length;
  report("registration (11 languages, avatars, persistence)", passed === checks.length, `${passed}/${checks.length} checks`);
  for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
  await context.close();
} finally {
  await browser.close();
  server.stop();
}
if (failed) { console.log(`REGISTRATION TESTS FAILED: ${failed}`); process.exit(1); }
console.log("REGISTRATION TESTS PASSED");
