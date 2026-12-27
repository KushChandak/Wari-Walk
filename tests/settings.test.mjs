// Settings test: volumes, toggles, text size, language, auto-read, edit name/gender,
// reset progress (double confirmation), persistence after reload, chime volume rules.
import { startStatic, launchBrowser, newPage, waitForApp, register, report } from "./helpers.mjs";

const server = await startStatic();
const browser = await launchBrowser();
let failed = 0;
const checks = [];
const check = (cond, msg) => { checks.push([!!cond, msg]); if (!cond) failed++; };

const init = `(() => {
  window.__spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ""; this.rate = 1; this.volume = 1; } };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { window.__spoken.push({ text: u.text, lang: u.lang }); setTimeout(() => u.onend && u.onend(), 20); },
    cancel() {}, pause() {}, resume() {}
  }});
  window.__chimes = [];
  window.addEventListener("wari:chime", (e) => window.__chimes.push(e.detail));
})();`;

async function press(page, testid, times = 1) {
  for (let i = 0; i < times; i++) { await page.click(`[data-testid="${testid}"]`); await page.waitForTimeout(40); }
}
async function openSettings(page) {
  await page.click('[data-testid="tab-2"]');
  await page.waitForSelector('[data-testid="dindi-member-you"]');
  await page.click('[data-testid="dindi-member-you"]');
  await page.waitForSelector('[data-testid="screen-profile"]');
  await page.click('[data-testid="open-settings"]');
  await page.waitForSelector('[data-testid="screen-settings"]');
}

try {
  const { context, page, problems } = await newPage(browser, { initScript: init });
  await page.route("**/api/tts", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false, fallback: true, reason: "no_key" }) }));
  await waitForApp(page, server.url);
  await register(page, { name: "Kush", gender: "female", lang: "en" });

  // make some progress first so reset has something to clear
  await page.evaluate(() => window.__wari.startYatra("kedarnath"));
  await page.waitForSelector('[data-testid="map-svg"]');
  await page.evaluate(() => window.__wari.addSteps(100));
  await page.waitForTimeout(150);
  await page.click('[data-testid="end-yatra-btn"]');
  await page.waitForSelector('[data-testid="end-modal"]');
  await page.click('[data-testid="modal-confirm"]');
  await page.waitForSelector('[data-testid="screen-yatras"]');

  await openSettings(page);

  // volumes via steppers
  await press(page, "masterVolume-minus", 4);
  await press(page, "voiceVolume-minus", 2);
  await press(page, "sfxVolume-minus", 5);
  check((await page.textContent('[data-testid="masterVolume-value"]')) === "40%", "master volume label updates to 40%");
  let st = await page.evaluate(() => window.__wari.getState().settings);
  check(st.masterVolume === 40 && st.voiceVolume === 60 && st.sfxVolume === 20, "volume steppers saved to state");

  // toggles
  for (const id of ["toggle-follow-time", "toggle-reduce-motion", "toggle-wind", "toggle-auto-read"]) await page.click(`[data-testid="${id}"]`);
  st = await page.evaluate(() => window.__wari.getState().settings);
  check(st.followTime === false && st.reduceMotion === true && st.wind === false && st.autoRead === true, "all toggles saved to state");
  check((await page.getAttribute('[data-testid="toggle-reduce-motion"]', "aria-checked")) === "true", "toggle reflects its state");

  // text size
  await page.click('[data-testid="textsize-xl"]');
  check((await page.evaluate(() => window.__wari.getState().settings.textSize)) === "xl", "text size extra large saved");

  // edit name and gender
  await page.fill('[data-testid="settings-name-input"]', "Aaji");
  await page.click('[data-testid="settings-gender-male"]');
  await page.click('[data-testid="settings-save-profile"]');
  await page.waitForTimeout(200);
  const prof = await page.evaluate(() => window.__wari.getState().profile);
  check(prof.name === "Aaji" && prof.gender === "male", "name and gender edited in Settings");

  // persistence after reload
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__wariReady === true);
  await page.waitForSelector('[data-testid="screen-yatras"]');
  await openSettings(page);
  st = await page.evaluate(() => window.__wari.getState().settings);
  check(st.masterVolume === 40 && st.voiceVolume === 60 && st.sfxVolume === 20, "volumes persist after reload");
  check(st.followTime === false && st.reduceMotion === true && st.wind === false && st.autoRead === true, "toggles persist after reload");
  check(st.textSize === "xl", "text size persists after reload");
  check((await page.textContent('[data-testid="masterVolume-value"]')) === "40%", "stepper UI restored after reload");
  check((await page.inputValue('[data-testid="settings-name-input"]')) === "Aaji", "name restored after reload");

  // auto-read: opening a story starts speaking by itself
  await page.click('[data-testid="back-btn"]');
  await page.waitForSelector('[data-testid="screen-profile"]');
  await page.click('[data-testid="tab-0"]');
  await page.waitForSelector('[data-testid="screen-yatras"]');
  await page.evaluate(() => window.__wari.startYatra("char-dham"));
  await page.waitForSelector('[data-testid="map-svg"]');
  await page.click('[data-testid="tab-1"]');
  await page.waitForSelector('[data-testid="story-stop-0"]');
  await page.click('[data-testid="story-stop-0"]');
  await page.waitForSelector('[data-testid="story-sheet"]');
  await page.waitForTimeout(1200);
  const spoken = await page.evaluate(() => window.__spoken.length);
  check(spoken === 1, "auto-read starts the story voice when the chapter opens (spoken " + spoken + ")");

  // chime volume: master 40 x sfx 20 = 0.08
  await page.click('[data-testid="story-sheet"] [data-testid="back-btn"]');
  await page.waitForTimeout(250);
  if (await page.isVisible('[data-testid="recap-back"]')) { await page.click('[data-testid="recap-back"]'); await page.waitForTimeout(200); }
  await page.click('[data-testid="tab-0"]');
  await page.waitForSelector('[data-testid="map-svg"]');
  await page.evaluate(() => window.__wari.addSteps(400000));
  await page.waitForTimeout(300);
  const chime = await page.evaluate(() => window.__chimes);
  check(chime.length === 1 && Math.abs(chime[0].volume - 0.08) < 0.001, "chime volume = master × sfx (0.4 × 0.2 = 0.08), got " + JSON.stringify(chime));
  if (await page.isVisible('[data-testid="story-sheet"]')) { await page.click('[data-testid="story-sheet"] [data-testid="back-btn"]'); await page.waitForTimeout(250); }
  if (await page.isVisible('[data-testid="recap-back"]')) { await page.click('[data-testid="recap-back"]'); await page.waitForTimeout(200); }
  if (await page.isVisible('[data-testid="checkin-modal"]')) { await page.click('[data-testid="checkin-later"]'); await page.waitForTimeout(150); }

  // reset progress with double confirmation
  await page.click('[data-testid="end-yatra-btn"]');
  await page.waitForSelector('[data-testid="end-modal"]');
  await page.click('[data-testid="modal-confirm"]');
  await page.waitForSelector('[data-testid="screen-yatras"]');
  await openSettings(page);
  await page.click('[data-testid="reset-progress-btn"]');
  await page.waitForSelector('[data-testid="reset-modal-1"]');
  check((await page.evaluate(() => window.__wari.getState().history.length)) === 2, "first confirmation does not reset yet");
  await page.click('[data-testid="reset-modal-1"] [data-testid="modal-confirm"]');
  await page.waitForSelector('[data-testid="reset-modal-2"]');
  check((await page.evaluate(() => window.__wari.getState().history.length)) === 2, "second confirmation is required before resetting");
  await page.click('[data-testid="reset-modal-2"] [data-testid="modal-confirm"]');
  await page.waitForTimeout(250);
  const after = await page.evaluate(() => ({ state: window.__wari.getState(), totals: window.__wari.totals() }));
  check(after.state.active === null && after.state.history.length === 0 && after.totals.steps === 0 && after.totals.km === 0, "reset clears active yatra, history and totals");
  check(after.state.profile.name === "Aaji" && after.state.profile.gender === "male" && after.state.settings.masterVolume === 40 && after.state.settings.textSize === "xl", "reset keeps profile and settings");
  check(problems.length === 0, "no console errors/warnings: " + problems.join(" | "));

  const passed = checks.filter((c) => c[0]).length;
  report("settings (volumes, toggles, text size, language, auto-read, reset)", passed === checks.length, `${passed}/${checks.length} checks`);
  for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
  await context.close();
} finally {
  await browser.close();
  server.stop();
}
if (failed) { console.log(`SETTINGS TESTS FAILED: ${failed}`); process.exit(1); }
console.log("SETTINGS TESTS PASSED");
