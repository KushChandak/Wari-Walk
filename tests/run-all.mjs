// Runs every Wari Walk test script in order and prints a summary.
// Usage: node tests/run-all.mjs   (build the web bundle first: npx expo export --platform web --output-dir dist)
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const scripts = ["map-validator.mjs", "map-end.test.mjs", "map-detail.test.mjs", "e2e.test.mjs", "back.test.mjs", "time.test.mjs", "registration.test.mjs", "settings.test.mjs", "tts.test.mjs"];
const results = [];
for (const script of scripts) {
  console.log(`\n===== ${script} =====`);
  const r = spawnSync(process.execPath, [path.join(dir, script)], { stdio: "inherit", cwd: path.join(dir, "..") });
  results.push({ script, ok: r.status === 0 });
}
console.log("\n===== SUMMARY =====");
let failed = 0;
for (const r of results) { console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.script}`); if (!r.ok) failed++; }
console.log(failed === 0 ? `\nALL ${results.length} TEST SCRIPTS PASSED` : `\n${failed} TEST SCRIPT(S) FAILED`);
process.exit(failed ? 1 : 0);
