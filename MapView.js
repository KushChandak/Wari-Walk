// Data-driven SVG map for Wari Walk. One fixed map segment (no tiles, no mirror,
// no repeat); the camera is clamped to [map end - margin, map start + margin] and
// shows a calm sky/ground fade past the ends. Draws terrain, mountains, water, paths,
// objects, waypoints, the walker, wind, weather and time-of-day light.
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect, Text as SvgText, Image as SvgImage } from "react-native-svg";
import { labelWidth, walkerPoint, waypointLabelRect } from "./mapGeometry";
import { CAMERA_MARGIN, cameraForWalker, cameraInfo, clampCamera, rgbCss } from "./mapEnv";
import { stopName } from "./i18n_extra";
import MaleAvatar from "./MaleAvatar";

const WALKER = require("./assets/wari/walker.png");
const OUT = "#2F3A33";
const DHAMS = new Set(["yamunotri", "gangotri", "kedarnath", "badrinath", "pandharpur"]);

const hexToRgb = (hex) => { const h = hex.replace("#", ""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
const mix = (a, b, t) => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
const pts = (points) => points.map((p) => p.join(",")).join(" ");
const pathD = (points) => points.map((p, i) => (i === 0 ? "M" : "L") + p[0] + " " + p[1]).join(" ");

function snowCapPolygon(points, capFrac) {
  let peak = 0;
  for (let i = 1; i < points.length; i++) if (points[i][1] < points[peak][1]) peak = i;
  const minY = points[peak][1];
  let maxY = minY;
  for (const p of points) maxY = Math.max(maxY, p[1]);
  const capY = minY + (maxY - minY) * capFrac;
  const n = points.length;
  const left = [];
  for (let k = 1; k <= n; k++) {
    const a = points[(peak - k + 1 + n) % n], b = points[(peak - k + n) % n];
    if (a[1] <= capY) left.push(a);
    else { const t = (capY - a[1]) / (b[1] - a[1] || 1); left.push([a[0] + (b[0] - a[0]) * t, capY]); break; }
  }
  const right = [];
  for (let k = 1; k <= n; k++) {
    const a = points[(peak + k - 1) % n], b = points[(peak + k) % n];
    if (a[1] <= capY) right.push(a);
    else { const t = (capY - a[1]) / (b[1] - a[1] || 1); right.push([a[0] + (b[0] - a[0]) * t, capY]); break; }
  }
  return [...left, ...right.reverse()];
}

// ---------- scenery ----------
function Tree({ o, env }) {
  const r = o.r, p = env.palette;
  const sway = env.sway ? Math.sin(env.t * 0.85 + o.x * 0.021 + o.y * 0.013) * 2.2 : 0;
  const winter = env.bareTrees && env.snowDust > 0.4;
  const green = o.variant === "deodar" ? p.treeDeodar : o.variant === "rhodo" ? p.treeRhodo : o.variant === "banyan" ? "#3F6B45" : o.variant === "mango" ? "#4E7F48" : o.variant === "neem" ? "#6B9A58" : p.treePine;
  let canopy;
  if (winter) {
    canopy = (
      <G>
        <Path d={`M0 ${-r * 0.9} L0 ${-r * 2.1} M0 ${-r * 1.3} L${-r * 0.7} ${-r * 2.0} M0 ${-r * 1.5} L${r * 0.7} ${-r * 2.2} M0 ${-r * 1.7} L${-r * 0.45} ${-r * 2.4}`} stroke="#6B5A4A" strokeWidth={Math.max(2.5, r * 0.1)} strokeLinecap="round" fill="none" />
        {[[0, -r * 2.15, r * 0.22], [-r * 0.7, -r * 2.02, r * 0.18], [r * 0.7, -r * 2.22, r * 0.18], [-r * 0.45, -r * 2.42, r * 0.16]].map(([dx, dy, rr], i) => <Circle key={i} cx={dx} cy={dy} r={rr} fill="#F4F8FB" />)}
      </G>
    );
  } else if (o.variant === "pine" || o.variant === "deodar") {
    const layers = o.variant === "deodar" ? 4 : 3;
    const top = o.variant === "deodar" ? -r * 2.9 : -r * 2.5;
    const tris = [];
    for (let i = 0; i < layers; i++) {
      const f = i / layers, yTop = top + f * r * 1.5, yBase = yTop + r * 1.25, half = r * (0.55 + f * 0.55);
      tris.push(<Polygon key={i} points={`${-half},${yBase} 0,${yTop} ${half},${yBase}`} fill={green} stroke={OUT} strokeWidth={2.2} strokeLinejoin="round" />);
    }
    canopy = <G>{tris}{env.snowDust > 0.3 ? <Polygon points={`${-r * 0.3},${top + r * 0.5} 0,${top} ${r * 0.3},${top + r * 0.5}`} fill="#F8FBFD" opacity={Math.min(0.9, env.snowDust)} /> : null}</G>;
  } else if (o.variant === "rhodo") {
    canopy = (
      <G>
        <Circle cx={0} cy={-r * 1.45} r={r * 0.95} fill={green} stroke={OUT} strokeWidth={2.2} />
        {[[-0.45, -1.6], [0.35, -1.75], [0.05, -1.25], [-0.2, -1.95], [0.55, -1.35], [-0.6, -1.25]].map(([dx, dy], i) => <Circle key={i} cx={dx * r} cy={dy * r} r={r * 0.13} fill={p.rhodoFlower} />)}
      </G>
    );
  } else if (o.variant === "banyan") {
    canopy = (
      <G>
        {[-0.55, -0.2, 0.25, 0.6].map((dx, i) => <Line key={i} x1={dx * r} y1={-r * 1.2} x2={dx * r} y2={0} stroke="#5B4632" strokeWidth={3} />)}
        {[[-0.5, -1.35, 0.72], [0.5, -1.35, 0.72], [0, -1.75, 0.85]].map(([dx, dy, rr], i) => <Circle key={i} cx={dx * r} cy={dy * r} r={rr * r} fill={green} stroke={OUT} strokeWidth={2.2} />)}
      </G>
    );
  } else if (o.variant === "mango") {
    canopy = (
      <G>
        <Ellipse cx={0} cy={-r * 1.45} rx={r * 0.98} ry={r * 0.82} fill={green} stroke={OUT} strokeWidth={2.2} />
        {[[-0.35, -1.35], [0.3, -1.6], [0.1, -1.15]].map(([dx, dy], i) => <Circle key={i} cx={dx * r} cy={dy * r} r={r * 0.12} fill="#F2B84B" />)}
      </G>
    );
  } else {
    canopy = <G>{[[-0.4, -1.35, 0.62], [0.4, -1.4, 0.62], [0, -1.75, 0.66]].map(([dx, dy, rr], i) => <Circle key={i} cx={dx * r} cy={dy * r} r={rr * r} fill={green} stroke={OUT} strokeWidth={2} />)}</G>;
  }
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      <Ellipse cx={env.shadowDx || 0} cy={2} rx={r * 0.95} ry={r * 0.3} fill={`rgba(20,35,28,${env.shadowAlpha})`} />
      <Rect x={-r * 0.13} y={-r * 0.95} width={r * 0.26} height={r * 0.95} rx={r * 0.08} fill="#7A5230" stroke={OUT} strokeWidth={2} />
      <G transform={`translate(0, ${-r * 0.75}) rotate(${sway}) translate(0, ${r * 0.75})`}>
        {canopy}
        {!winter && env.snowDust > 0.3 ? <Ellipse cx={0} cy={-r * 2.05} rx={r * 0.55} ry={r * 0.22} fill="#F8FBFD" opacity={Math.min(0.85, env.snowDust * 0.8)} /> : null}
      </G>
    </G>
  );
}

function Hut({ o, env }) {
  const w = o.w, h = o.h;
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      <Ellipse cx={env.shadowDx || 0} cy={2} rx={w * 0.55} ry={h * 0.2} fill={`rgba(20,35,28,${env.shadowAlpha})`} />
      <Rect x={-w / 2} y={-h * 0.1} width={w} height={h * 0.6} rx={4} fill={env.palette.hutWall} stroke={OUT} strokeWidth={2.5} />
      <Polygon points={`${-w / 2 - 5},${-h * 0.08} 0,${-h * 0.62} ${w / 2 + 5},${-h * 0.08}`} fill={env.palette.hutRoof} stroke={OUT} strokeWidth={2.5} strokeLinejoin="round" />
      <Rect x={-w * 0.12} y={h * 0.16} width={w * 0.24} height={h * 0.34} rx={3} fill="#7A5230" stroke={OUT} strokeWidth={2} />
      <Rect x={w * 0.16} y={h * 0.08} width={w * 0.14} height={h * 0.14} fill="#F6D98A" />
      {env.snowDust > 0.4 ? <Polygon points={`${-w * 0.3},${-h * 0.24} 0,${-h * 0.6} ${w * 0.3},${-h * 0.24}`} fill="#F8FBFD" opacity={0.9} /> : null}
    </G>
  );
}

function Rock({ o, env }) {
  const r = o.r;
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      <Ellipse cx={env.shadowDx || 0} cy={2} rx={r * 1.05} ry={r * 0.35} fill={`rgba(20,35,28,${env.shadowAlpha})`} />
      <Path d={`M${-r} ${r * 0.35} Q${-r * 1.05} ${-r * 0.35} ${-r * 0.35} ${-r * 0.85} Q${r * 0.25} ${-r * 1.05} ${r * 0.8} ${-r * 0.45} Q${r * 1.1} ${r * 0.1} ${r * 0.85} ${r * 0.4} Z`} fill={env.palette.rock} stroke="#6F6A60" strokeWidth={2.2} />
      <Path d={`M${-r * 0.45} ${-r * 0.35} Q0 ${-r * 0.7} ${r * 0.35} ${-r * 0.4}`} stroke="rgba(255,255,255,0.45)" strokeWidth={2} fill="none" />
      {env.snowDust > 0.5 ? <Ellipse cx={0} cy={-r * 0.72} rx={r * 0.55} ry={r * 0.22} fill="#F8FBFD" opacity={0.9} /> : null}
    </G>
  );
}

function Temple({ o, env }) {
  const w = o.w, h = o.h, p = env.palette;
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      <Ellipse cx={env.shadowDx || 0} cy={2} rx={w * 0.55} ry={h * 0.16} fill={`rgba(20,35,28,${env.shadowAlpha})`} />
      <Rect x={-w * 0.48} y={h * 0.3} width={w * 0.96} height={h * 0.16} rx={4} fill="#D9CDB6" stroke={OUT} strokeWidth={2.5} />
      <Rect x={-w * 0.3} y={-h * 0.08} width={w * 0.6} height={h * 0.42} rx={4} fill={p.temple} stroke={OUT} strokeWidth={2.5} />
      <Rect x={-w * 0.09} y={h * 0.08} width={w * 0.18} height={h * 0.26} rx={3} fill="#5A3A22" stroke={OUT} strokeWidth={2} />
      <Path d={`M${-w * 0.26} ${-h * 0.08} Q${-w * 0.2} ${-h * 0.34} ${-w * 0.05} ${-h * 0.46} L${w * 0.05} ${-h * 0.46} Q${w * 0.2} ${-h * 0.34} ${w * 0.26} ${-h * 0.08} Z`} fill={o.variant === "deccan" ? "#D98B4A" : p.templeRoof} stroke={OUT} strokeWidth={2.5} strokeLinejoin="round" />
      {[0.16, 0.28, 0.38].map((f, i) => <Line key={i} x1={-w * (0.26 - f * 0.45)} y1={-h * f} x2={w * (0.26 - f * 0.45)} y2={-h * f} stroke="rgba(255,255,255,0.35)" strokeWidth={2} />)}
      <Circle cx={0} cy={-h * 0.5} r={w * 0.045} fill="#F2B84B" stroke={OUT} strokeWidth={2} />
      <Polygon points={`0,${-h * 0.54} ${w * 0.16},${-h * 0.6} 0,${-h * 0.64}`} fill="#E8871E" stroke={OUT} strokeWidth={1.8} strokeLinejoin="round" />
      {env.snowDust > 0.4 ? <Ellipse cx={0} cy={-h * 0.45} rx={w * 0.08} ry={h * 0.035} fill="#F8FBFD" opacity={0.85} /> : null}
    </G>
  );
}

function Arch({ o, env }) {
  const w = o.w, h = o.h;
  return (
    <G transform={`translate(${o.x}, ${o.y}) rotate(${o.angle || 0})`}>
      <Ellipse cx={env.shadowDx || 0} cy={2} rx={w * 0.5} ry={h * 0.35} fill={`rgba(20,35,28,${env.shadowAlpha})`} />
      {[-1, 1].map((side) => <Rect key={side} x={side * w * 0.36 - w * 0.06} y={-h * 1.7} width={w * 0.12} height={h * 1.7} rx={3} fill={env.palette.arch} stroke={OUT} strokeWidth={2.2} />)}
      <Rect x={-w * 0.5} y={-h * 2.15} width={w} height={h * 0.5} rx={6} fill={env.palette.arch} stroke={OUT} strokeWidth={2.4} />
      {[-2, -1, 0, 1, 2].map((i) => <Circle key={i} cx={i * w * 0.17} cy={-h * 1.9} r={2.6} fill="#F2B84B" />)}
    </G>
  );
}

function Bridge({ o, env }) {
  const dx = o.x2 - o.x1, dy = o.y2 - o.y1, len = Math.hypot(dx, dy), deg = (Math.atan2(dy, dx) * 180) / Math.PI, w = o.width || 22;
  const planks = [];
  for (let x = -len / 2 + 8; x < len / 2; x += 10) planks.push(<Line key={x} x1={x} y1={-w / 2 + 2} x2={x} y2={w / 2 - 2} stroke="rgba(60,40,20,0.35)" strokeWidth={1.5} />);
  return (
    <G transform={`translate(${(o.x1 + o.x2) / 2}, ${(o.y1 + o.y2) / 2}) rotate(${deg})`}>
      <Rect x={-len / 2} y={-w / 2} width={len} height={w} rx={4} fill={env.palette.bridge} stroke={OUT} strokeWidth={2.4} />
      {planks}
      {[-1, 1].map((side) => <Line key={side} x1={-len / 2} y1={side * (w / 2)} x2={len / 2} y2={side * (w / 2)} stroke={env.palette.bridgeRail} strokeWidth={3} />)}
    </G>
  );
}

function Grass({ o, env }) {
  const r = o.r, sway = env.sway ? Math.sin(env.t * 1.4 + o.x * 0.05) * 3 : 0;
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      {[-r * 0.6, -r * 0.2, r * 0.2, r * 0.6].map((dx, i) => <Path key={i} d={`M${dx} 0 Q${dx + sway * 0.5} ${-r * 0.7} ${dx + sway} ${-r * 1.2}`} stroke="#5F8A4A" strokeWidth={2.2} strokeLinecap="round" fill="none" />)}
    </G>
  );
}

function Flowers({ o }) {
  const r = o.r, colors = ["#FFFFFF", "#F6C453", "#F29BB0"];
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      {[0, 1, 2].map((i) => {
        const dx = (i - 1) * r * 0.55;
        return (
          <G key={i}>
            <Line x1={dx} y1={0} x2={dx} y2={-r * 0.9} stroke="#5F8A4A" strokeWidth={1.8} />
            <Circle cx={dx} cy={-r} r={r * 0.26} fill={colors[i]} />
            <Circle cx={dx} cy={-r} r={r * 0.1} fill="#E8871E" />
          </G>
        );
      })}
    </G>
  );
}

function Scenery({ o, env }) {
  switch (o.type) {
    case "tree": return <Tree o={o} env={env} />;
    case "hut": return <Hut o={o} env={env} />;
    case "rock": return <Rock o={o} env={env} />;
    case "temple": return <Temple o={o} env={env} />;
    case "arch": return <Arch o={o} env={env} />;
    case "bridge": return <Bridge o={o} env={env} />;
    case "grass": return <Grass o={o} env={env} />;
    case "flowers": return <Flowers o={o} env={env} />;
    default: return null;
  }
}

const sortY = (o) => (o.type === "bridge" ? (o.y1 + o.y2) / 2 : o.y ?? 0);

const MapView = forwardRef(function MapView({ yatra, km, lang, settings, timeState, seasonState, gender, onStopPress, onStats }, ref) {
  const map = yatra.map, W = map.width, H = map.height, p = map.palette;
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const [cameraY, setCameraY] = useState(0);
  const [tick, setTick] = useState(0);
  const reduce = !!settings?.reduceMotion;
  const windOn = settings?.wind !== false && !reduce;
  const scale = layout.width > 0 ? layout.width / W : 1;
  const viewH = layout.height > 0 ? layout.height / scale : 800;
  const walker = useMemo(() => walkerPoint(yatra, km), [yatra, km]);
  const camRef = useRef(0), scaleRef = useRef(scale), viewHRef = useRef(viewH), followRef = useRef(true), dragRef = useRef(null);
  camRef.current = cameraY; scaleRef.current = scale; viewHRef.current = viewH;

  // follow the walker when km or layout changes
  useEffect(() => {
    followRef.current = true;
    setCameraY(cameraForWalker(walker.y, viewH, H));
  }, [km, viewH, H, walker.y]);

  // gentle animation tick (wind, water, sway) unless Reduce motion is on
  useEffect(() => {
    if (reduce) return undefined;
    const id = setInterval(() => setTick((x) => (x + 1) % 100000), 180);
    return () => clearInterval(id);
  }, [reduce]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderGrant: () => { followRef.current = false; dragRef.current = { cam: camRef.current }; },
      onPanResponderMove: (_, g) => { if (dragRef.current) setCameraY(clampCamera(dragRef.current.cam - g.dy / scaleRef.current, H, viewHRef.current)); },
      onPanResponderRelease: () => { dragRef.current = null; },
      onPanResponderTerminate: () => { dragRef.current = null; },
    })
  ).current;

  const cam = cameraInfo(cameraY, H, viewH);
  const cy = cam.cameraY;
  const t = tick * 0.18;
  const time = timeState;
  const season = seasonState && seasonState.active ? seasonState.params : null;
  const snowDust = season ? (season.snowAmount > 0.9 ? 1 : season.snowAmount > 0.5 ? 0.55 : season.snowAmount > 0.3 ? 0.25 : 0.1) : 0;
  const env = { t, sway: windOn, shadowAlpha: time.shadowAlpha, shadowDx: ((time.sun ? time.sun.x : 0.5) - 0.5) * 16, palette: p, snowDust, bareTrees: !!(season && season.bareTrees > 0.5) };
  const waterRgb = mix(hexToRgb(p.water), time.waterRgb, 0.5), waterDeep = mix(hexToRgb(p.waterDeep), time.waterRgb, 0.45);
  const riverScale = season ? season.riverWidth : 1, frozen = season ? season.frozen : 0;
  const viewTop = cy - 160, viewBottom = cy + viewH + 160;
  const objects = useMemo(() => [...map.objects].sort((a, b) => sortY(a) - sortY(b)), [map]);
  const drawn = objects.filter((o) => sortY(o) >= viewTop && sortY(o) <= viewBottom);
  const groundFade = rgbCss(mix(hexToRgb(p.grassAlt), time.lightRgb, 0.25));
  const tintTop = Math.max(0, cy), tintBottom = Math.min(H + CAMERA_MARGIN, cy + viewH);

  useImperativeHandle(ref, () => ({
    setCamera(y) { followRef.current = false; const c = clampCamera(y, H, viewH); setCameraY(c); return c; },
    recenter() { followRef.current = true; setCameraY(cameraForWalker(walker.y, viewH, H)); },
    getCamera() { return cameraInfo(camRef.current, H, viewHRef.current); },
    getStats() {
      const c = cameraInfo(camRef.current, H, viewHRef.current);
      return { mapId: yatra.id, cameraY: c.cameraY, min: c.min, max: c.max, viewH: viewHRef.current, scale: scaleRef.current, width: layout.width, height: layout.height, tilesRendered: 1, segmentsRendered: 1, mirrored: false, repeated: false, beyondEnd: c.beyondEnd, beyondStart: c.beyondStart, objectsDrawn: drawn.length };
    },
  }));

  useEffect(() => {
    if (onStats) onStats({ mapId: yatra.id, cameraY: cy, min: cam.min, max: cam.max, viewH, scale, width: layout.width, height: layout.height, tilesRendered: 1, segmentsRendered: 1, mirrored: false, repeated: false, beyondEnd: cam.beyondEnd, beyondStart: cam.beyondStart, objectsDrawn: drawn.length });
  }, [cy, viewH, scale, layout.width, layout.height, yatra.id]);

  const bob = Math.abs(Math.sin(t * 6)) * -5, swayDeg = Math.sin(t * 6) * 2;

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setLayout({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })} {...pan.panHandlers}>
      {layout.width > 0 && layout.height > 0 ? (
        <Svg width={layout.width} height={layout.height} viewBox={`0 ${cy} ${W} ${viewH}`} testID="map-svg">
          {/* calm sky fade (also the margin past the map end) */}
          <Rect x={0} y={cy} width={W} height={viewH} fill={time.skyBottom} />
          {cy < 0 ? (
            <G>
              {time.starAlpha > 0.02 ? Array.from({ length: 46 }, (_, i) => <Circle key={i} cx={(i * 137 + 53) % W} cy={-CAMERA_MARGIN + ((i * 71 + 17) % CAMERA_MARGIN)} r={1 + (i % 3) * 0.5} fill="#FFFFFF" opacity={Math.min(1, time.starAlpha)} />) : null}
              {time.sun && time.sun.visible ? (
                <G>
                  <Circle cx={time.sun.x * W} cy={-CAMERA_MARGIN * (0.15 + 0.7 * time.sun.y)} r={34} fill={time.sun.type === "sun" ? "rgba(255,225,150,0.28)" : "rgba(220,230,255,0.22)"} />
                  <Circle cx={time.sun.x * W} cy={-CAMERA_MARGIN * (0.15 + 0.7 * time.sun.y)} r={17} fill={time.sun.type === "sun" ? "#FFE08A" : "#EEF2FF"} />
                  {time.sun.type === "moon" ? <Circle cx={time.sun.x * W + 7} cy={-CAMERA_MARGIN * (0.15 + 0.7 * time.sun.y) - 4} r={14} fill={time.skyTop} /> : null}
                </G>
              ) : null}
            </G>
          ) : null}
          {/* ground fade past the start */}
          <Rect x={0} y={H} width={W} height={CAMERA_MARGIN + 4} fill={groundFade} />
          <Rect x={0} y={0} width={W} height={H} fill={p.grass} />
          {(map.terrain || []).map((z, i) => <Polygon key={i} points={pts(z.points)} fill={z.type === "alpine" ? p.alpine : z.type === "snowfield" ? p.snow : p.grassAlt} opacity={z.type === "alpine" ? 0.55 : z.type === "snowfield" ? 0.7 : 0.6} />)}
          {/* seasonal snow cover (higher altitude = more snow; top of map is highest) */}
          {season ? (
            <G>
              <Polygon points={`0,0 ${W},0 ${W},${season.snowLine * H} ${Array.from({ length: 13 }, (_, i) => { const x = W - i * 60; return `${x},${season.snowLine * H + Math.sin(x * 0.02 + 1.3) * 18}`; }).join(" ")}`} fill="#F4F8FB" opacity={0.3 + 0.55 * season.snowAmount} />
              <Polygon points={`${Array.from({ length: 13 }, (_, i) => { const x = i * 60; return `${x},${season.snowLine * H + Math.sin(x * 0.02 + 1.3) * 18}`; }).join(" ")} ${W},${season.snowLine * H + 70} 0,${season.snowLine * H + 70}`} fill="#F4F8FB" opacity={0.12 + 0.2 * season.snowAmount} />
            </G>
          ) : null}
          {/* mountains */}
          {(map.mountains || []).map((m) => (
            <G key={m.id}>
              <Polygon points={pts(m.points)} fill={m.layer === "far" ? p.mountainFar : p.mountainNear} stroke="rgba(60,80,100,0.18)" strokeWidth={2} />
              {m.snowCap ? <Polygon points={pts(snowCapPolygon(m.points, Math.min(0.7, 0.34 + (season ? season.snowAmount * 0.22 : 0.08))))} fill={p.snowCap} /> : null}
            </G>
          ))}
          {/* water */}
          {map.water.map((w) => {
            if (w.type === "river") {
              const width = w.width * riverScale, d = pathD(w.points);
              return (
                <G key={w.id}>
                  <Path d={d} stroke={p.shore} strokeWidth={width + 10} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  <Path d={d} stroke={rgbCss(waterRgb)} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  <Path d={d} stroke={rgbCss(waterDeep, 0.55)} strokeWidth={width * 0.45} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  {!reduce ? <Path d={d} stroke="rgba(255,255,255,0.42)" strokeWidth={Math.max(2, width * 0.14)} strokeDasharray="16 26" strokeDashoffset={-t * 22} strokeLinecap="round" fill="none" /> : null}
                  {!reduce ? <Path d={d} stroke="rgba(255,255,255,0.28)" strokeWidth={Math.max(1.5, width * 0.09)} strokeDasharray="8 34" strokeDashoffset={t * 16} strokeLinecap="round" fill="none" /> : null}
                  {frozen > 0.3 ? <Path d={d} stroke="#EBF4FA" strokeWidth={width * 0.8} strokeLinecap="round" fill="none" opacity={0.55 * frozen} /> : null}
                </G>
              );
            }
            return <Polygon key={w.id} points={pts(w.points)} fill={rgbCss(waterRgb)} stroke={p.shore} strokeWidth={10} />;
          })}
          {/* paths */}
          {map.paths.map((path) => (
            <G key={path.id}>
              <Path d={pathD(path.points)} stroke={p.pathEdge} strokeWidth={path.width + 6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path d={pathD(path.points)} stroke={p.path} strokeWidth={path.width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path d={pathD(path.points)} stroke="rgba(255,255,255,0.35)" strokeWidth={2} strokeDasharray="10 16" strokeLinecap="round" fill="none" />
            </G>
          ))}
          {/* scenery */}
          {drawn.map((o) => <Scenery key={o.id} o={o} env={env} />)}
          {/* walker */}
          <Ellipse cx={walker.x} cy={walker.y + 2} rx={26} ry={8} fill={`rgba(20,35,28,${time.shadowAlpha + 0.04})`} />
          <G transform={`translate(${walker.x}, ${walker.y + 2}) rotate(${swayDeg}) translate(0, ${bob})`}>
            {gender === "male" ? <MaleAvatar x={-36} y={-176} width={72} height={176} phase={t * 6} walking /> : <SvgImage href={WALKER} x={-36} y={-176} width={72} height={176} preserveAspectRatio="xMidYMid meet" />}
          </G>
          {/* waypoints and labels (always on top of scenery) */}
          {yatra.waypoints.map((wp, i) => {
            const reached = km >= wp.km - 0.001;
            const isDham = DHAMS.has(wp.id);
            const stop = yatra.stops[i] || { key: "stop." + wp.id, name: [wp.id, wp.id] };
            const name = stopName(stop, lang);
            const width = Math.max(labelWidth(wp), 14 + name.length * 8.5);
            const rect = waypointLabelRect(wp);
            const x1 = wp.labelSide === "left" ? wp.x - 22 - width : wp.x + 22;
            return (
              <G key={wp.id} onPress={() => reached && onStopPress && onStopPress(i)}>
                <Circle cx={wp.x} cy={wp.y} r={11} fill={reached ? "#1E5B43" : "#FFFFFF"} stroke={isDham ? "#E8871E" : "#1E5B43"} strokeWidth={3} />
                {reached ? <Circle cx={wp.x} cy={wp.y} r={4} fill="#FFFFFF" /> : null}
                <Rect x={x1} y={rect.y1} width={width} height={rect.y2 - rect.y1} rx={12} fill="rgba(255,255,255,0.93)" stroke={isDham ? "#E8B27A" : "#C9DCCF"} strokeWidth={1.5} />
                <SvgText x={x1 + width / 2} y={wp.y + 6} fontSize={19} fontWeight="600" fill="#1B3A2C" textAnchor="middle">{name}</SvgText>
              </G>
            );
          })}
          {/* wind streaks and drifting leaves */}
          {windOn ? (
            <G>
              {Array.from({ length: 7 }, (_, i) => {
                const x = ((i * 211 + t * (16 + i * 4)) % (W + 240)) - 120, y = cy + ((i * 173 + 60) % Math.max(1, viewH)), len = 70 + (i % 3) * 34;
                return <Path key={i} d={`M${x} ${y} Q${x + len / 2} ${y - 5} ${x + len} ${y}`} stroke="#FFFFFF" strokeWidth={2.5} opacity={0.05 + (i % 2) * 0.03} fill="none" strokeLinecap="round" />;
              })}
              {Array.from({ length: 5 }, (_, i) => {
                const x = ((i * 263 + t * (24 + i * 5)) % (W + 120)) - 60, y = cy + ((i * 197 + t * 14) % Math.max(1, viewH));
                return <Ellipse key={i} cx={x} cy={y} rx={7} ry={3.2} fill="rgba(110,140,80,0.55)" transform={`rotate(${(t * 70 + i * 40) % 360}, ${x}, ${y})`} />;
              })}
            </G>
          ) : null}
          {/* season weather */}
          {season ? (
            <G>
              {season.cloud > 0.05 ? Array.from({ length: 5 }, (_, i) => <Ellipse key={i} cx={(i * 197 + 80) % W} cy={cy + 40 + (i % 3) * 46} rx={150} ry={46} fill="#E1E8EE" opacity={0.2 * season.cloud} />) : null}
              {season.mist > 0.05 ? Array.from({ length: 3 }, (_, i) => <Rect key={i} x={0} y={cy + viewH * (0.25 + i * 0.28)} width={W} height={60} fill="#FFFFFF" opacity={0.16 * season.mist} />) : null}
              {season.rain > 0.05 && !reduce ? Array.from({ length: 70 }, (_, i) => { const rx = (i * 97 + 31) % W, ry = cy + (((i * 173) % Math.max(1, viewH)) + t * 320) % Math.max(1, viewH); return <Line key={i} x1={rx} y1={ry} x2={rx - 4} y2={ry + 16} stroke="#DCE8F2" strokeWidth={1.6} opacity={0.4 * season.rain} />; }) : null}
              {season.snowAmount > 0.6 && !reduce ? Array.from({ length: 46 }, (_, i) => { const sx = (i * 113 + Math.sin(t * 0.6 + i) * 18 + W) % W, sy = cy + (((i * 157) % Math.max(1, viewH)) + t * 42) % Math.max(1, viewH); return <Circle key={i} cx={sx} cy={sy} r={1.6 + (i % 3) * 0.7} fill="#FFFFFF" opacity={0.75 * season.snowAmount} />; }) : null}
              {season.golden > 0.05 ? <Rect x={0} y={Math.max(0, cy)} width={W} height={Math.min(H, cy + viewH) - Math.max(0, cy)} fill="#FFBE5A" opacity={0.12 * season.golden} /> : null}
            </G>
          ) : null}
          {/* time-of-day light tint over the map (not the sky margin) */}
          {tintBottom > tintTop ? <Rect x={0} y={tintTop} width={W} height={tintBottom - tintTop} fill={rgbCss(time.lightRgb)} opacity={time.lightAlpha} /> : null}
        </Svg>
      ) : null}
    </View>
  );
});

export default MapView;
