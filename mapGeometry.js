// Geometry helpers shared by the map renderer and the validator.

export function distPointSegment(p, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + vx * t, cy = a.y + vy * t;
  return { dist: Math.hypot(p.x - cx, p.y - cy), t, x: cx, y: cy };
}

export function distPointPolyline(p, points) {
  let best = Infinity, info = null;
  for (let i = 0; i < points.length - 1; i++) {
    const a = { x: points[i][0], y: points[i][1] }, b = { x: points[i + 1][0], y: points[i + 1][1] };
    const r = distPointSegment(p, a, b);
    if (r.dist < best) { best = r.dist; info = { dist: r.dist, x: r.x, y: r.y, t: r.t, segmentIndex: i, a, b }; }
  }
  return info || { dist: Infinity, x: 0, y: 0, t: 0, segmentIndex: -1, a: null, b: null };
}

export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distToPolygonEdge(p, poly) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = { x: poly[i][0], y: poly[i][1] }, b = { x: poly[(i + 1) % poly.length][0], y: poly[(i + 1) % poly.length][1] };
    best = Math.min(best, distPointSegment(p, a, b).dist);
  }
  return best;
}

export function samplePolyline(points, step = 4) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const ax = points[i][0], ay = points[i][1], bx = points[i + 1][0], by = points[i + 1][1];
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) { const t = k / n; out.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, segmentIndex: i }); }
  }
  const last = points[points.length - 1];
  out.push({ x: last[0], y: last[1], segmentIndex: points.length - 2 });
  return out;
}

export function waterAt(map, p) {
  let best = { inWater: false, depth: 0, body: null };
  for (const w of map.water) {
    if (w.type === "river") {
      const d = distPointPolyline(p, w.points).dist, half = w.width / 2;
      if (d <= half && half - d > best.depth) best = { inWater: true, depth: half - d, body: w };
    } else if (w.type === "lake" && pointInPolygon(p, w.points)) {
      const depth = distToPolygonEdge(p, w.points);
      if (depth > best.depth) best = { inWater: true, depth, body: w };
    }
  }
  return best;
}

export function distToWaterEdge(map, p) {
  const inside = waterAt(map, p);
  if (inside.inWater) return -inside.depth;
  let best = Infinity;
  for (const w of map.water) {
    if (w.type === "river") best = Math.min(best, distPointPolyline(p, w.points).dist - w.width / 2);
    else if (w.type === "lake") best = Math.min(best, distToPolygonEdge(p, w.points));
  }
  return best === Infinity ? 1000 : best;
}

export function nearestPath(map, p) {
  let best = null;
  for (const path of map.paths) {
    const info = distPointPolyline(p, path.points);
    if (!best || info.dist < best.dist) best = { ...info, path };
  }
  return best;
}

export function angleBetweenLines(a1, a2, b1, b2) {
  const angA = Math.atan2(a2.y - a1.y, a2.x - a1.x), angB = Math.atan2(b2.y - b1.y, b2.x - b1.x);
  let d = Math.abs(angA - angB) % Math.PI;
  if (d > Math.PI / 2) d = Math.PI - d;
  return (d * 180) / Math.PI;
}

export function rotatedRectCorners(cx, cy, w, h, angleDeg) {
  const a = (angleDeg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), hw = w / 2, hh = h / 2;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([dx, dy]) => ({ x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos }));
}

export function archFootprint(obj) {
  const corners = rotatedRectCorners(obj.x, obj.y, obj.w, obj.h, obj.angle || 0);
  const pts = [...corners];
  for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4]; pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); }
  pts.push({ x: obj.x, y: obj.y });
  return pts;
}

export function objectRect(obj) {
  switch (obj.type) {
    case "arch": {
      const c = rotatedRectCorners(obj.x, obj.y, obj.w, obj.h, obj.angle || 0);
      const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
      return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
    }
    case "bridge": {
      const hw = (obj.width || 20) / 2;
      return { x1: Math.min(obj.x1, obj.x2) - hw, y1: Math.min(obj.y1, obj.y2) - hw, x2: Math.max(obj.x1, obj.x2) + hw, y2: Math.max(obj.y1, obj.y2) + hw };
    }
    case "temple": case "hut":
      return { x1: obj.x - obj.w / 2, y1: obj.y - obj.h / 2, x2: obj.x + obj.w / 2, y2: obj.y + obj.h / 2 };
    case "shrine": {
      const r = (obj.r || 32) + 4;
      return { x1: obj.x - r, y1: obj.y - r, x2: obj.x + r, y2: obj.y + r };
    }
    default: {
      const r = obj.r || 12;
      return { x1: obj.x - r, y1: obj.y - r, x2: obj.x + r, y2: obj.y + r };
    }
  }
}

export function rectsIntersect(a, b) { return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1; }
export function isSoftObject(obj) { return obj.type === "grass" || obj.type === "flowers"; }

export function labelWidth(wp) {
  const names = wp.name ? Object.values(wp.name) : [wp.id];
  const longest = Math.max(...names.map((n) => String(n).length), String(wp.id).length);
  // reserve room for the " · 999 km" distance suffix so boxes do not jump as km changes
  return Math.max(64, 14 + (longest + 9) * 8.5);
}
export function waypointLabelRect(wp) {
  const width = labelWidth(wp), h = 34;
  const x = wp.labelSide === "left" ? wp.x - 40 - width : wp.x + 40;
  return { x1: x, y1: wp.y - h / 2, x2: x + width, y2: wp.y + h / 2 };
}
export function waypointMarkerRect(wp) { return { x1: wp.x - 14, y1: wp.y - 14, x2: wp.x + 14, y2: wp.y + 14 }; }

// Where the walker stands on the path for a given km (between two waypoints).
export function walkerPoint(yatra, km) {
  const wps = yatra.waypoints;
  const path = yatra.map.paths[0].points;
  const k = Math.max(0, Math.min(yatra.endKm, Number(km) || 0));
  let i = 0;
  while (i < wps.length - 2 && k >= wps[i + 1].km) i++;
  const a = wps[i], b = wps[i + 1];
  const span = b.km - a.km;
  const t = span > 0 ? Math.max(0, Math.min(1, (k - a.km) / span)) : 1;
  const i0 = a.pathIndex, i1 = b.pathIndex;
  let total = 0;
  const segs = [];
  for (let j = i0; j < i1; j++) {
    const l = Math.hypot(path[j + 1][0] - path[j][0], path[j + 1][1] - path[j][1]);
    segs.push(l); total += l;
  }
  let target = total * t;
  for (let s = 0; s < segs.length; s++) {
    if (target <= segs[s] || s === segs.length - 1) {
      const u = segs[s] > 0 ? Math.min(1, target / segs[s]) : 0;
      const p0 = path[i0 + s], p1 = path[i0 + s + 1];
      return { x: p0[0] + (p1[0] - p0[0]) * u, y: p0[1] + (p1[1] - p0[1]) * u, angle: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) };
    }
    target -= segs[s];
  }
  const last = path[path.length - 1];
  return { x: last[0], y: last[1], angle: 0 };
}
