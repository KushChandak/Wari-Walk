// Shared helpers for Wari Walk web tests: static server for the exported web build,
// headless Chrome via playwright-core, console capture and a mocked clock.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, "..");
export const DIST = path.join(ROOT, "dist");
const CHROME = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ttf": "font/ttf", ".ico": "image/x-icon", ".svg": "image/svg+xml" };

export async function startStatic() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/") p = "/index.html";
    const fp = path.join(DIST, p);
    if (!fp.startsWith(DIST) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(fp).toLowerCase()] || "application/octet-stream" });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  return { url: `http://127.0.0.1:${port}`, stop: () => server.close() };
}

export async function launchBrowser() {
  return chromium.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
}

export function mockDateScript(iso) {
  return `(() => {
    const RealDate = Date;
    const fixed = new RealDate(${JSON.stringify(iso)}).getTime();
    class MockDate extends RealDate {
      constructor(...args) { if (args.length === 0) super(fixed); else super(...args); }
      static now() { return fixed; }
    }
    window.Date = MockDate;
  })();`;
}

export async function newPage(browser, { time = null, storage = null, initScript = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 430, height: 860 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const problems = [];
  page.on("console", (msg) => { if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`); });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  if (time) await page.addInitScript(mockDateScript(time));
  if (initScript) await page.addInitScript(initScript);
  if (storage) await page.addInitScript((data) => { for (const [k, v] of Object.entries(data)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); }, storage);
  return { context, page, problems };
}

export async function waitForApp(page, url) {
  await page.goto(url + "/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__wariReady === true, null, { timeout: 15000 });
}

export async function register(page, { name = "Kush", gender = "female", lang = "en" } = {}) {
  await page.waitForSelector('[data-testid="name-input"]');
  await page.click('[data-testid="lang-dropdown"]');
  await page.waitForSelector(`[data-testid="lang-option-${lang}"]`);
  await page.click(`[data-testid="lang-option-${lang}"]`);
  await page.waitForTimeout(150);
  if (gender === "male") await page.click('[data-testid="gender-male"]');
  await page.fill('[data-testid="name-input"]', name);
  await page.click('[data-testid="register-continue"]');
  await page.waitForSelector('[data-testid="screen-yatras"]');
}

export function report(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  return ok;
}
