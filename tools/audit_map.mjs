import fs from "node:fs";
const read = (f) => fs.readFileSync(f, "utf8");
const strip = (code) => code.replace(/^import[\s\S]*?;\s*$/gm, "").replace(/export\s+(const|function)\s+/g, "$1 ");
const geo = strip(read("mapGeometry.js"));
const { distPointPolyline, distToWaterEdge, nearestPath, pointInPolygon, waypointLabelRect, waypointMarkerRect, rectsIntersect } = new Function(geo + "\nreturn { distPointPolyline, distToWaterEdge, nearestPath, pointInPolygon, waypointLabelRect, waypointMarkerRect, rectsIntersect };")();
const { ROUTES } = new Function(strip(read("mapRoutes.js")) + "\nreturn { ROUTES };")();
const loadMap = (file, name) => new Function(strip(read(file)) + `\nreturn ${name};`)();
const maps = { pandharpur: loadMap("mapDataPandharpur.js","PANDHARPUR_MAP"), kedarnath: loadMap("mapDataKedarnath.js","KEDARNATH_MAP"), "char-dham": loadMap("mapDataCharDham.js","CHAR_DHAM_MAP") };
function visualRect(o) {
  if (o.type === "tree") {
    const r = o.r;
    const top = o.type === "tree" && (o.variant === "deodar") ? 2.9 * r : o.variant === "pine" ? 2.5 * r : o.variant === "banyan" ? 2.3 * r : 2.0 * r;
    const half = o.variant === "banyan" ? 1.25 * r : o.variant === "pine" || o.variant === "deodar" ? 1.1 * r : 1.0 * r;
    return { x1: o.x - half, y1: o.y - top, x2: o.x + half, y2: o.y + 4 };
  }
  if (o.type === "hut") return { x1: o.x - o.w / 2 - 5, y1: o.y - o.h * 0.62, x2: o.x + o.w / 2 + 5, y2: o.y + o.h * 0.5 };
  if (o.type === "rock") return { x1: o.x - o.r * 1.1, y1: o.y - o.r * 1.05, x2: o.x + o.r * 1.1, y2: o.y + o.r * 0.4 };
  if (o.type === "temple") return { x1: o.x - o.w * 0.55, y1: o.y - o.h * 0.65, x2: o.x + o.w * 0.55, y2: o.y + o.h * 0.46 };
  if (o.type === "arch") { const w=o.w,h=o.h; return { x1: o.x - w*0.6, y1: o.y - h*2.2, x2: o.x + w*0.6, y2: o.y + h*0.4 }; }
  if (o.type === "bridge") { const hw=(o.width||22)/2; return { x1: Math.min(o.x1,o.x2)-hw, y1: Math.min(o.y1,o.y2)-hw, x2: Math.max(o.x1,o.x2)+hw, y2: Math.max(o.y1,o.y2)+hw }; }
  if (o.type === "shrine") { const r=o.r||34; return { x1: o.x-r-4, y1: o.y-r-4, x2: o.x+r+4, y2: o.y+r+4 }; }
  return { x1: o.x - 12, y1: o.y - 14, x2: o.x + 12, y2: o.y + 4 };
}
for (const [id, map] of Object.entries(maps)) {
  const route = ROUTES[id];
  const mapWp = Object.fromEntries(map.waypoints.map(w => [w.id, w]));
  const waypoints = route.waypoints.map(([wid, realKm]) => ({ id: wid, ...mapWp[wid], km: Math.round(realKm * route.scale * 10) / 10 }));
  const problems = [];
  for (const o of map.objects) {
    const r = visualRect(o);
    if (r.x1 < 0 || r.y1 < 0 || r.x2 > map.width || r.y2 > map.height) problems.push(`OUT-OF-BOUNDS ${o.id} (${o.type}) rect ${JSON.stringify(r)}`);
    if (o.type !== "bridge" && o.type !== "arch" && o.type !== "grass" && o.type !== "flowers") {
      const c = { x: o.x, y: o.y };
      const dwe = distToWaterEdge(map, c);
      const need = o.type === "tree" ? o.r * 1.1 + 6 : o.type === "rock" ? o.r * 1.1 + 6 : o.type === "hut" ? Math.max(o.w,o.h)/2 + 6 : o.type === "shrine" ? (o.r||34)+6 : 20;
      if (dwe < need) problems.push(`WATER ${o.id} (${o.type}) clearance ${dwe.toFixed(1)} < ${need.toFixed(1)}`);
      const np = nearestPath(map, c);
      const pneed = o.type === "tree" ? o.r * 1.1 + 8 : o.type === "rock" ? o.r * 1.1 + 8 : o.type === "hut" ? Math.max(o.w,o.h)/2 + 8 : o.type === "shrine" ? (o.r||34)+8 : 20;
      if (np.dist < pneed) problems.push(`PATH ${o.id} (${o.type}) dist ${np.dist.toFixed(1)} < ${pneed.toFixed(1)}`);
      for (const m of map.mountains) {
        const pts = [[r.x1,r.y1],[r.x2,r.y1],[r.x2,r.y2],[r.x1,r.y2],[(r.x1+r.x2)/2,(r.y1+r.y2)/2]];
        if (pts.some(([x,y]) => pointInPolygon({x,y}, m.points))) { problems.push(`MOUNTAIN ${o.id} (${o.type}) overlaps ${m.id}`); break; }
      }
    }
    for (const wp of waypoints) {
      if (o.type === "grass" || o.type === "flowers") continue;
      if (rectsIntersect(r, waypointMarkerRect(wp))) problems.push(`WAYPOINT-MARKER ${o.id} covers ${wp.id}`);
      if (rectsIntersect(r, waypointLabelRect(wp))) problems.push(`WAYPOINT-LABEL ${o.id} covers label of ${wp.id}`);
    }
  }
  // visual overlaps between solid objects (same-cluster trees exempt)
  const solid = map.objects.filter(o => !["grass","flowers","bridge","arch"].includes(o.type)).map(o => ({ o, r: visualRect(o) }));
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
    const A = solid[i], B = solid[j];
    if (A.o.type === "tree" && B.o.type === "tree" && A.o.cluster && A.o.cluster === B.o.cluster) continue;
    if (rectsIntersect(A.r, B.r)) problems.push(`OVERLAP ${A.o.id} (${A.o.type}) with ${B.o.id} (${B.o.type})`);
  }
  // label bounds
  for (const wp of waypoints) {
    const lr = waypointLabelRect(wp);
    if (lr.x1 < 0 || lr.x2 > map.width || lr.y1 < 0 || lr.y2 > map.height) problems.push(`LABEL-OUT ${wp.id} ${JSON.stringify(lr)}`);
  }
  console.log(`\n== ${id}: ${problems.length} issues`);
  for (const p of problems) console.log("  " + p);
}
