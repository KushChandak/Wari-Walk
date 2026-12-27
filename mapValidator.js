// Map placement validator: arches, bridges, overlaps, water/path/mountain rules and
// waypoint coverage. Used by tests/map-validator.mjs and by the app in dev.
import {
  angleBetweenLines, archFootprint, distPointSegment, distToWaterEdge, isSoftObject, nearestPath,
  objectRect, pointInPolygon, rectsIntersect, samplePolyline, waterAt, waypointLabelRect, waypointMarkerRect,
} from "./mapGeometry";

const r1 = (n) => Math.round(n * 10) / 10;

export function validateMap(map, waypoints) {
  const violations = [];
  const add = (rule, id, message, coords) => violations.push({ rule, id, message, coords });
  const W = map.width, H = map.height, path = map.paths[0], pathHalf = path.width / 2;

  waypoints.forEach((wp, i) => {
    const p = path.points[wp.pathIndex];
    if (!p || Math.hypot(p[0] - wp.x, p[1] - wp.y) > 1) add("waypoint-off-path", wp.id, `waypoint ${wp.id} (${wp.x}, ${wp.y}) is not at path point ${wp.pathIndex}`, [wp.x, wp.y]);
    if (i === 0 && wp.km !== 0) add("waypoint-km", wp.id, `first waypoint ${wp.id} must have km 0`, [wp.x, wp.y]);
    if (i > 0 && !(wp.km > waypoints[i - 1].km)) add("waypoint-km-order", wp.id, `waypoint ${wp.id} km ${wp.km} is not greater than ${waypoints[i - 1].id}`, [wp.x, wp.y]);
    if (wp.x < 0 || wp.x > W || wp.y < 0 || wp.y > H) add("out-of-bounds", wp.id, `waypoint ${wp.id} is outside the map`, [wp.x, wp.y]);
  });

  for (const o of map.objects) {
    const r = objectRect(o);
    if (r.x1 < 0 || r.y1 < 0 || r.x2 > W || r.y2 > H) add("out-of-bounds", o.id, `${o.type} ${o.id} leaves the map`, [o.x ?? o.x1, o.y ?? o.y1]);
  }

  for (const o of map.objects.filter((x) => x.type === "arch")) {
    const near = nearestPath(map, { x: o.x, y: o.y });
    if (near.dist > pathHalf + 12) add("arch-off-path", o.id, `arch ${o.id} at (${o.x}, ${o.y}) is ${near.dist.toFixed(1)} px from the path`, [o.x, o.y]);
    for (const pt of archFootprint(o)) {
      const w = waterAt(map, pt);
      if (w.inWater) { add("arch-footprint-water", o.id, `arch ${o.id} footprint point (${r1(pt.x)}, ${r1(pt.y)}) is in ${w.body.id}`, [r1(pt.x), r1(pt.y)]); break; }
    }
  }

  const bridges = map.objects.filter((o) => o.type === "bridge");
  for (const b of bridges) {
    const a = { x: b.x1, y: b.y1 }, c = { x: b.x2, y: b.y2 }, mid = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
    if (!waterAt(map, mid).inWater) { add("bridge-not-over-water", b.id, `bridge ${b.id} midpoint (${mid.x}, ${mid.y}) is not in water`, [mid.x, mid.y]); continue; }
    if (waterAt(map, a).inWater) add("bridge-end-in-water", b.id, `bridge ${b.id} end (${a.x}, ${a.y}) is in water`, [a.x, a.y]);
    if (waterAt(map, c).inWater) add("bridge-end-in-water", b.id, `bridge ${b.id} end (${c.x}, ${c.y}) is in water`, [c.x, c.y]);
    const near = nearestPath(map, mid);
    const ang = angleBetweenLines(a, c, near.a, near.b);
    if (ang > 20) add("bridge-misaligned", b.id, `bridge ${b.id} differs from the path direction by ${ang.toFixed(1)}°`, [mid.x, mid.y]);
    const len = Math.hypot(c.x - a.x, c.y - a.y), ux = (c.x - a.x) / len, uy = (c.y - a.y) / len;
    let span = 0;
    for (const dir of [1, -1]) {
      let d = 0;
      while (d < 400) { if (!waterAt(map, { x: mid.x + ux * d * dir, y: mid.y + uy * d * dir }).inWater) break; d += 1; }
      span += d;
    }
    if (len < span + 8) add("bridge-too-short", b.id, `bridge ${b.id} length ${len.toFixed(1)} does not span water width ${span.toFixed(1)} with landings`, [mid.x, mid.y]);
    if (len > span + 80) add("bridge-too-long", b.id, `bridge ${b.id} length ${len.toFixed(1)} is far longer than water width ${span.toFixed(1)}`, [mid.x, mid.y]);
  }

  for (const p of map.paths) {
    const samples = samplePolyline(p.points, 3);
    let lastWaterIdx = -999, lastMountain = null;
    samples.forEach((s, idx) => {
      if (waterAt(map, s).inWater) {
        const covered = bridges.some((b) => distPointSegment(s, { x: b.x1, y: b.y1 }, { x: b.x2, y: b.y2 }).dist <= b.width / 2 + 1.5);
        if (!covered && idx - lastWaterIdx > 8) { add("path-water-no-bridge", p.id, `path ${p.id} crosses water at (${r1(s.x)}, ${r1(s.y)}) without a bridge`, [r1(s.x), r1(s.y)]); lastWaterIdx = idx; }
      }
      for (const m of map.mountains) {
        if (pointInPolygon(s, m.points) && lastMountain !== m.id) { add("path-through-mountain", p.id, `path ${p.id} enters ${m.id} at (${r1(s.x)}, ${r1(s.y)})`, [r1(s.x), r1(s.y)]); lastMountain = m.id; }
      }
    });
  }

  for (const o of map.objects) {
    if (o.type === "bridge" || o.type === "arch") continue;
    const c = { x: o.x, y: o.y }, soft = isSoftObject(o);
    let waterClear = 2, pathClear = 2;
    if (o.type === "tree") { waterClear = o.r * 0.7; pathClear = o.r * 0.7; }
    else if (o.type === "rock") { waterClear = o.r; pathClear = o.r; }
    else if (o.type === "hut") { waterClear = Math.max(o.w, o.h) / 2; pathClear = Math.max(o.w, o.h) / 2; }
    else if (o.type === "temple") { waterClear = Math.min(o.w, o.h) * 0.6; pathClear = 20; }
    else if (o.type === "shrine") { waterClear = (o.r || 32) + 6; pathClear = (o.r || 32) + 8; }
    const dwe = distToWaterEdge(map, c);
    if (dwe < waterClear) add("object-in-water", o.id, `${o.type} ${o.id} at (${o.x}, ${o.y}) is in or touching water (clearance ${dwe.toFixed(1)} < ${waterClear.toFixed(1)})`, [o.x, o.y]);
    if (!soft) {
      const np = nearestPath(map, c);
      if (np.dist < pathHalf + pathClear) add("object-on-path", o.id, `${o.type} ${o.id} at (${o.x}, ${o.y}) is on the path (distance ${np.dist.toFixed(1)})`, [o.x, o.y]);
    }
    for (const m of map.mountains) if (pointInPolygon(c, m.points)) add("object-in-mountain", o.id, `${o.type} ${o.id} at (${o.x}, ${o.y}) is inside ${m.id}`, [o.x, o.y]);
  }

  const rects = map.objects.map((o) => ({ o, r: objectRect(o) }));
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const A = rects[i], B = rects[j];
      if (isSoftObject(A.o) || isSoftObject(B.o)) continue;
      if (A.o.type === "tree" && B.o.type === "tree" && A.o.cluster && A.o.cluster === B.o.cluster) continue;
      if (rectsIntersect(A.r, B.r)) add("object-overlap", `${A.o.id}+${B.o.id}`, `${A.o.id} (${A.o.x ?? A.o.x1}, ${A.o.y ?? A.o.y1}) overlaps ${B.o.id} (${B.o.x ?? B.o.x1}, ${B.o.y ?? B.o.y1})`, [A.o.x ?? A.o.x1, A.o.y ?? A.o.y1]);
    }
  }

  for (const wp of waypoints) {
    const marker = waypointMarkerRect(wp), label = waypointLabelRect(wp);
    for (const { o, r } of rects) {
      if (isSoftObject(o)) continue;
      if (rectsIntersect(r, marker)) add("waypoint-covered", `${wp.id}<-${o.id}`, `${o.id} covers waypoint marker ${wp.id} at (${wp.x}, ${wp.y})`, [wp.x, wp.y]);
      else if (rectsIntersect(r, label)) add("waypoint-covered", `${wp.id}<-${o.id}`, `${o.id} covers the label of ${wp.id} at (${wp.x}, ${wp.y})`, [wp.x, wp.y]);
    }
  }
  return violations;
}

export function validateYatra(yatra) {
  return validateMap(yatra.map, yatra.waypoints);
}
