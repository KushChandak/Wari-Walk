// TTS test: client fallback to the device/browser voice (speechSynthesis on web) when
// the Sarvam proxy is unavailable, plus the server-side chunking/cache checks (Python).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStatic, launchBrowser, newPage, waitForApp, register, report } from "./helpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let failed = 0;
const checks = [];
const check = (cond, msg) => { checks.push([!!cond, msg]); if (!cond) failed++; };

// 1. server-side chunking / cache key / key handling (Python, stdlib only)
const PY = process.env.PYTHON || "C:\\Users\\avina\\AppData\\Local\\Programs\\Python\\Python313\\python.exe";
const py = spawnSync(PY, [path.join(__dirname, "test_tts_server.py")], { encoding: "utf-8" });
check(py.status === 0, "server/tts.py chunking + cache key tests pass" + (py.status !== 0 ? ": " + (py.stderr || py.stdout).slice(-300) : ""));

// 2. client fallback to speechSynthesis when the proxy has no key / fails
const init = `(() => {
  window.__spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ""; this.rate = 1; this.volume = 1; } };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { window.__spoken.push({ text: u.text, lang: u.lang }); setTimeout(() => u.onend && u.onend(), 20); },
    cancel() {}, pause() {}, resume() {}
  }});
})();`;
const server = await startStatic();
const browser = await launchBrowser();
try {
  const { context, page, problems } = await newPage(browser, { initScript: init });
  await page.route("**/api/tts", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false, fallback: true, reason: "no_key" }) }));
  await waitForApp(page, server.url);
  await register(page, { name: "K", gender: "female", lang: "en" });
  await page.evaluate(() => window.__wari.startYatra("char-dham"));
  await page.waitForSelector('[data-testid="map-svg"]');
  await page.click('[data-testid="open-stories"]');
  await page.waitForSelector('[data-testid="story-stop-0"]');
  await page.click('[data-testid="story-stop-0"]');
  await page.waitForSelector('[data-testid="tts-play"]');
  check((await page.textContent('[data-testid="tts-play"]')).includes("Listen"), "Listen button shown on the story chapter");
  await page.click('[data-testid="tts-play"]');
  await page.waitForTimeout(600);
  const fb = await page.evaluate(() => ({ spoken: window.__spoken, debug: window.__wari.tts.getDebug() }));
  check(fb.spoken.length === 1, "speechSynthesis.speak called once when Sarvam is unavailable (got " + fb.spoken.length + ")");
  check(fb.spoken[0] && fb.spoken[0].text.includes("Long before there were roads") && fb.spoken[0].lang === "en-IN", "fallback speaks the story text in the app language (en-IN)");
  check(fb.debug.lastMode === "speechSynthesis", "TTS debug reports speechSynthesis fallback");
  check(problems.length === 0, "fallback shows no error and logs no console errors/warnings: " + problems.join(" | "));
  await context.close();
} finally {
  await browser.close();
  server.stop();
}
const passed = checks.filter((c) => c[0]).length;
report("TTS (chunking, cache key, speechSynthesis fallback)", passed === checks.length, `${passed}/${checks.length} checks`);
for (const [ok, msg] of checks) if (!ok) console.log("   FAILED:", msg);
if (failed) { console.log(`TTS TESTS FAILED: ${failed}`); process.exit(1); }
console.log("TTS TESTS PASSED");
