// Generates clean, validated scenery + temple shrine placements for all three maps.
// Uses the real geometry rules plus stricter visual bounds/overlap checks.
import fs from "node:fs";

const read = (f) => fs.readFileSync(f, "utf8");
const strip = (code) => code.replace(/^import[\s\S]*?;\s*$/gm, "").replace(/export\s+(const|function)\s+/g, "$1 ");
const geo = strip(read("mapGeometry.js"));
const G = new Function(geo + "\nreturn { distPointSegment, distPointPolyline, distToWaterEdge, nearestPath, pointInPolygon, waypointLabelRect, waypointMarkerRect, rectsIntersect, archFootprint, objectRect };")();
const { ROUTES } = new Function(strip(read("mapRoutes.js")) + "\nreturn { ROUTES };")();
const loadMap = (file, name) => new Function(strip(read(file)) + `\nreturn ${name};`)();
const maps = {
  pandharpur: loadMap("mapDataPandharpur.js", "PANDHARPUR_MAP"),
  kedarnath: loadMap("mapDataKedarnath.js", "KEDARNATH_MAP"),
  "char-dham": loadMap("mapDataCharDham.js", "CHAR_DHAM_MAP"),
};
const SHRINES = {
  pandharpur: { alandi: "alandi", jejuri: "jejuri", pandharpur: "pandharpur" },
  kedarnath: { haridwar: "haridwar", rishikesh: "rishikesh", devprayag: "devprayag", rudraprayag: "rudraprayag", ukhimath: "ukhimath", guptkashi: "guptkashi", kedarnath: "kedarnath" },
  "char-dham": { haridwar: "haridwar", rishikesh: "rishikesh", yamunotri: "yamunotri", uttarkashi: "uttarkashi", gangotri: "gangotri", guptkashi: "guptkashi", kedarnath: "kedarnath", joshimath: "joshimath", badrinath: "badrinath" },
};
const TARGETS = {
  pandharpur: { clusters: 22, rocks: 12, grass: 16, flowers: 14 },
  kedarnath: { clusters: 18, rocks: 10, grass: 12, flowers: 10 },
  "char-dham": { clusters: 24, rocks: 14, grass: 16, flowers: 14 },
};

function visualRect(o) {
  if (o.type === "tree") {
    const r = o.r;
    const top = o.variant === "deodar" ? 2.9 * r : o.variant === "pine" ? 2.5 * r : o.variant === "banyan" ? 2.3 * r : 2.0 * r;
    const half = o.variant === "banyan" ? 1.25 * r : o.variant === "pine" || o.variant === "deodar" ? 1.1 * r : 1.0 * r;
    return { x1: o.x - half, y1: o.y - top, x2: o.x + half, y2: o.y + 4 };
  }
  if (o.type === "hut") return { x1: o.x - o.w / 2 - 5, y1: o.y - o.h * 0.62, x2: o.x + o.w / 2 + 5, y2: o.y + o.h * 0.5 };
  if (o.type === "rock") return { x1: o.x - o.r * 1.1, y1: o.y - o.r * 1.05, x2: o.x + o.r * 1.1, y2: o.y + o.r * 0.4 };
  if (o.type === "temple") return { x1: o.x - o.w * 0.55, y1: o.y - o.h * 0.65, x2: o.x + o.w * 0.55, y2: o.y + o.h * 0.46 };
  if (o.type === "arch") {
    const fp = G.archFootprint(o);
    const xs = fp.map((p) => p.x), ys = fp.map((p) => p.y);
    return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
  }
  if (o.type === "bridge") { const hw = (o.width || 22) / 2; return { x1: Math.min(o.x1, o.x2) - hw, y1: Math.min(o.y1, o.y2) - hw, x2: Math.max(o.x1, o.x2) + hw, y2: Math.max(o.y1, o.y2) + hw }; }
  if (o.type === "shrine") { const r = (o.r || 32) + 4; return { x1: o.x - r, y1: o.y - r, x2: o.x + r, y2: o.y + r }; }
  return { x1: o.x - 12, y1: o.y - 14, x2: o.x + 12, y2: o.y + 4 };
}

function valid(obj, map, waypoints, existing, soft = false) {
  const r = visualRect(obj);
  if (r.x1 < 4 || r.y1 < 4 || r.x2 > map.width - 4 || r.y2 > map.height - 4) return false;
  const c = { x: obj.x, y: obj.y };
  if (soft) {
    if (G.distToWaterEdge(map, c) < 4) return false;
    for (const m of map.mountains) if (G.pointInPolygon(c, m.points)) return false;
    for (const wp of waypoints) if (Math.hypot(c.x - wp.x, c.y - wp.y) < 22) return false;
    for (const e of existing) if ((e.type === "grass" || e.type === "flowers") && Math.hypot(e.x - c.x, e.y - c.y) < 20) return false;
    return true;
  }
  let waterClear, pathClear;
  if (obj.type === "tree") { waterClear = obj.r * 1.1 + 6; pathClear = obj.r * 1.1 + 8; }
  else if (obj.type === "rock") { waterClear = obj.r * 1.1 + 6; pathClear = obj.r * 1.1 + 8; }
  else if (obj.type === "hut") { waterClear = Math.max(obj.w, obj.h) / 2 + 6; pathClear = Math.max(obj.w, obj.h) / 2 + 8; }
  else if (obj.type === "shrine") { waterClear = (obj.r || 32) + 6; pathClear = (obj.r || 32) + 8; }
  else { waterClear = 12; pathClear = 12; }
  if (G.distToWaterEdge(map, c) < waterClear) return false;
  const np = G.nearestPath(map, c);
  if (np.dist < map.paths[0].width / 2 + pathClear) return false;
  const pts = [[r.x1, r.y1], [r.x2, r.y1], [r.x2, r.y2], [r.x1, r.y2], [(r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2], [(r.x1 + r.x2) / 2, r.y1], [(r.x1 + r.x2) / 2, r.y2], [r.x1, (r.y1 + r.y2) / 2], [r.x2, (r.y1 + r.y2) / 2]];
  for (const m of map.mountains) {
    if (pts.some(([x, y]) => G.pointInPolygon({ x, y }, m.points))) return false;
    if (m.points.some(([x, y]) => x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2)) return false;
  }
  const or = G.objectRect(obj);
  if (or.x1 < 0 || or.y1 < 0 || or.x2 > map.width || or.y2 > map.height) return false;
  for (const wp of waypoints) {
    if (G.rectsIntersect(r, G.waypointMarkerRect(wp))) return false;
    if (G.rectsIntersect(r, G.waypointLabelRect(wp))) return false;
    if (G.rectsIntersect(or, G.waypointMarkerRect(wp))) return false;
    if (G.rectsIntersect(or, G.waypointLabelRect(wp))) return false;
  }
  for (const e of existing) {
    if (e.type === "grass" || e.type === "flowers") continue;
    if (obj.type === "tree" && e.type === "tree" && obj.cluster && obj.cluster === e.cluster) continue;
    if (G.rectsIntersect(r, visualRect(e))) return false;
    if (G.rectsIntersect(or, G.objectRect(e))) return false;
  }
  return true;
}

function validArch(arch, map, waypoints, existing) {
  const r = visualRect(arch);
  if (r.x1 < 4 || r.y1 < 4 || r.x2 > map.width - 4 || r.y2 > map.height - 4) return false;
  const fp = G.archFootprint(arch);
  for (const p of fp) if (G.waterAt ? false : false) {}
  for (const p of fp) {
    // water check using distToWaterEdge on footprint points
    if (G.distToWaterEdge(map, p) < 2) return false;
  }
  const np = G.nearestPath(map, { x: arch.x, y: arch.y });
  if (np.dist > map.paths[0].width / 2 + 12) return false;
  for (const wp of waypoints) {
    if (G.rectsIntersect(r, G.waypointMarkerRect(wp))) return false;
    if (G.rectsIntersect(r, G.waypointLabelRect(wp))) return false;
  }
  for (const e of existing) {
    if (e.type === "grass" || e.type === "flowers") continue;
    if (G.rectsIntersect(r, visualRect(e))) return false;
  }
  return true;
}

function placeArch(orig, map, waypoints, existing) {
  const path = map.paths[0].points;
  let bestIdx = 0, bestD = Infinity;
  for (let i = 0; i < path.length; i++) { const d = Math.hypot(path[i][0] - orig.x, path[i][1] - orig.y); if (d < bestD) { bestD = d; bestIdx = i; } }
  const cands = [];
  for (let delta = 0; delta <= 4; delta++) {
    for (const sign of [1, -1]) {
      const idx = Math.max(0, Math.min(path.length - 2, bestIdx + sign * delta));
      const a = path[idx], b = path[idx + 1];
      const ang = Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI * 10) / 10;
      cands.push({ x: a[0], y: a[1], angle: ang });
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      cands.push({ x: mx, y: my, angle: ang });
    }
  }
  for (const c of cands) {
    const arch = { ...orig, x: c.x, y: c.y, angle: c.angle };
    if (validArch(arch, map, waypoints, existing)) return arch;
  }
  return null;
}

function placeNear(wp, obj, map, waypoints, existing, distances, dys) {
  const side = wp.labelSide === "left" ? 1 : -1;
  const cands = [];
  for (const dist of distances) {
    for (const dy of dys) {
      cands.push([wp.x + side * dist, wp.y + dy]);
      cands.push([wp.x - side * dist, wp.y + dy]);
    }
  }
  for (const dist of distances) {
    for (const dx of [0, -30, 30]) {
      cands.push([wp.x + dx, wp.y - dist]);
      cands.push([wp.x + dx, wp.y + dist]);
    }
  }
  for (const [x, y] of cands) {
    const o = { ...obj, x, y };
    if (valid(o, map, waypoints, existing)) return o;
  }
  return null;
}

for (const [id, map] of Object.entries(maps)) {
  const route = ROUTES[id];
  const mapWp = Object.fromEntries(map.waypoints.map((w) => [w.id, w]));
  const waypoints = route.waypoints.map(([wid, realKm]) => ({ id: wid, ...mapWp[wid], km: Math.round(realKm * route.scale * 10) / 10, realKm }));
  const oldObjects = map.objects;
  const bridges = oldObjects.filter((o) => o.type === "bridge");
  const oldArches = oldObjects.filter((o) => o.type === "arch");
  const objects = [...bridges];
  // arches (repositioned so they never cover a waypoint)
  for (const a of oldArches) {
    const placed = placeArch(a, map, waypoints, objects);
    if (placed) objects.push(placed);
  }
  // temple photo shrines next to their waypoint
  const shrineMap = SHRINES[id];
  for (const wp of waypoints) {
    const img = shrineMap[wp.id];
    if (!img) continue;
    let placed = placeNear(wp, { id: "shrine-" + wp.id, type: "shrine", img, r: 32 }, map, waypoints, objects, [78, 92, 106, 120, 136], [-8, -40, 32, -70, 60]);
    if (!placed) placed = placeNear(wp, { id: "shrine-" + wp.id, type: "shrine", img, r: 28 }, map, waypoints, objects, [78, 92, 106, 120, 136, 150], [-8, -40, 32, -70, 60]);
    if (placed) objects.push(placed);
    else console.log("  !! could not place shrine", id, wp.id);
  }
  // huts near waypoints
  let hutCount = 0;
  for (const wp of waypoints) {
    const placed = placeNear(wp, { id: "hut-" + wp.id, type: "hut", w: 56, h: 44 }, map, waypoints, objects, [96, 112, 130, 148, 166], [-10, -48, 40, -78, 68]);
    if (placed) { objects.push(placed); hutCount++; }
  }
  // extra huts in bands if needed
  const bands = [];
  const ys = waypoints.map((w) => w.y).sort((a, b) => a - b);
  for (let i = 0; i < ys.length - 1; i++) bands.push(Math.round((ys[i] + ys[i + 1]) / 2));
  for (const y of bands) {
    if (hutCount >= waypoints.length + 2) break;
    for (const x of [110, 620]) {
      const o = { id: "hut-x" + hutCount, type: "hut", x, y, w: 56, h: 44 };
      if (valid(o, map, waypoints, objects)) { objects.push(o); hutCount++; break; }
    }
  }
  // tree clusters
  const variants = map.theme === "deccan" ? ["banyan", "mango", "neem"] : ["pine", "deodar", "rhodo"];
  const target = TARGETS[id];
  let clusters = 0, treeN = 1;
  const xs = [50, 100, 150, 570, 620, 670];
  for (let y = 70; y < map.height - 70 && clusters < target.clusters; y += 78) {
    for (const baseX of xs) {
      if (clusters >= target.clusters) break;
      const cluster = "c" + clusters;
      const r = 20 + (clusters % 3) * 3;
      const offsets = [[0, 0], [26, 18], [-22, 22]];
      const added = [];
      for (let k = 0; k < offsets.length; k++) {
        const [dx, dy] = offsets[k];
        const o = { id: "tree-" + treeN, type: "tree", variant: variants[(clusters + k) % variants.length], x: baseX + dx, y: y + dy, r, cluster };
        if (valid(o, map, waypoints, [...objects, ...added])) { added.push(o); treeN++; }
      }
      if (added.length >= 2) { objects.push(...added); clusters++; break; }
    }
  }
  // rocks
  let rocks = 0, rockN = 1;
  for (let y = 90; y < map.height - 90 && rocks < target.rocks; y += 110) {
    for (const x of [40, 680, 190, 530]) {
      if (rocks >= target.rocks) break;
      const o = { id: "rock-" + rockN, type: "rock", x, y, r: 14 + (rockN % 2) * 2 };
      if (valid(o, map, waypoints, objects)) { objects.push(o); rockN++; rocks++; break; }
    }
  }
  // grass
  let grass = 0, grassN = 1;
  for (let y = 70; y < map.height - 70 && grass < target.grass; y += 90) {
    for (const x of [180, 220, 500, 540, 140, 580]) {
      if (grass >= target.grass) break;
      const o = { id: "grass-" + grassN, type: "grass", x, y, r: 10 };
      if (valid(o, map, waypoints, objects, true)) { objects.push(o); grassN++; grass++; break; }
    }
  }
  // flowers
  let flowers = 0, flowerN = 1;
  for (let y = 100; y < map.height - 100 && flowers < target.flowers; y += 110) {
    for (const x of [200, 520, 160, 560]) {
      if (flowers >= target.flowers) break;
      const o = { id: "flower-" + flowerN, type: "flowers", x, y, r: 10 };
      if (valid(o, map, waypoints, objects, true)) { objects.push(o); flowerN++; flowers++; break; }
    }
  }
  // output JS lines
  const lines = [];
  for (const o of objects) {
    if (o.type === "bridge") lines.push(`    { id: "${o.id}", type: "bridge", x1: ${o.x1}, y1: ${o.y1}, x2: ${o.x2}, y2: ${o.y2}, width: ${o.width}, pathId: "${o.pathId}" },`);
    else if (o.type === "arch") lines.push(`    { id: "${o.id}", type: "arch", x: ${o.x}, y: ${o.y}, w: ${o.w}, h: ${o.h}, angle: ${o.angle} },`);
    else if (o.type === "shrine") lines.push(`    shrine("${o.id.slice(7)}", "${o.img}", ${o.x}, ${o.y}, ${o.r}),`);
    else if (o.type === "hut") lines.push(`    hut("${o.id.slice(4)}", ${o.x}, ${o.y}),`);
    else if (o.type === "tree") lines.push(`    tree(${o.id.slice(5)}, "${o.variant}", ${o.x}, ${o.y}, ${o.r}, "${o.cluster}"),`);
    else if (o.type === "rock") lines.push(`    rock(${o.id.slice(5)}, ${o.x}, ${o.y}, ${o.r}),`);
    else if (o.type === "grass") lines.push(`    grass(${o.id.slice(6)}, ${o.x}, ${o.y}),`);
    else if (o.type === "flowers") lines.push(`    flower(${o.id.slice(7)}, ${o.x}, ${o.y}),`);
  }
  fs.writeFileSync(`/tmp/opencode/objects-${id}.txt`, lines.join("\n"));
  console.log(`${id}: ${objects.length} objects (shrines ${objects.filter(o=>o.type==="shrine").length}, huts ${objects.filter(o=>o.type==="hut").length}, trees ${objects.filter(o=>o.type==="tree").length}, rocks ${objects.filter(o=>o.type==="rock").length}, grass ${objects.filter(o=>o.type==="grass").length}, flowers ${objects.filter(o=>o.type==="flowers").length}, arches ${objects.filter(o=>o.type==="arch").length}, bridges ${objects.filter(o=>o.type==="bridge").length})`);
}
