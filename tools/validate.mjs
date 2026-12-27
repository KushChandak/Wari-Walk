// Fast local map validator (no Expo build needed): loads the map data + geometry +
// validator as plain text and runs the same rules as the app. Usage: node tools/validate.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const strip = (code) => code.replace(/^import[\s\S]*?;\s*$/gm, "").replace(/export\s+(const|function)\s+/g, "$1 ");

const geo = strip(read("mapGeometry.js"));
const val = strip(read("mapValidator.js"));
const { validateMap } = new Function(geo + "\n" + val + "\nreturn { validateMap };")();

const { ROUTES } = new Function(strip(read("mapRoutes.js")) + "\nreturn { ROUTES };")();
const loadMap = (file, name) => new Function(strip(read(file)) + `\nreturn ${name};`)();
const maps = {
  pandharpur: loadMap("mapDataPandharpur.js", "PANDHARPUR_MAP"),
  kedarnath: loadMap("mapDataKedarnath.js", "KEDARNATH_MAP"),
  "char-dham": loadMap("mapDataCharDham.js", "CHAR_DHAM_MAP"),
};

let failed = 0;
for (const [id, map] of Object.entries(maps)) {
  const route = ROUTES[id];
  const mapWp = Object.fromEntries(map.waypoints.map((w) => [w.id, w]));
  const waypoints = route.waypoints.map(([wid, realKm]) => ({ id: wid, ...mapWp[wid], km: Math.round(realKm * route.scale * 10) / 10, realKm }));
  const violations = validateMap(map, waypoints);
  console.log(`${violations.length ? "FAIL" : "PASS"}  ${id}: ${violations.length} violation(s)`);
  for (const v of violations) console.log(`   [${v.rule}] ${v.id}: ${v.message}`);
  if (violations.length) failed++;
}
process.exit(failed ? 1 : 0);
