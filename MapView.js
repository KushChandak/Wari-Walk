// Data-driven SVG map for Wari Walk. One fixed map segment (no tiles, no mirror,
// no repeat); the map scrolls inside a ScrollView and the camera is clamped to
// [map end - margin, map start + margin], showing a calm sky/ground fade past the ends.
// Draws terrain, real snow cover, mountains, water, paths, objects, temple photo
// badges, waypoints with distance labels, the walker, wind and time-of-day light.
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, Rect, Stop, Text as SvgText, Image as SvgImage } from "react-native-svg";
import { labelWidth, walkerPoint, waypointLabelRect } from "./mapGeometry";
import { CAMERA_MARGIN, cameraForWalker, cameraInfo, clampCamera, rgbCss } from "./mapEnv";
import { localizeDigits, makeT } from "./i18n";
import { stopName } from "./i18n_extra";
import { TEMPLE_IMAGES } from "./templeImages";
import MaleAvatar from "./MaleAvatar";

const WALKER = require("./assets/wari/walker.png");
const OUT = "#2F3A33";
const DHAMS = new Set(["yamunotri", "gangotri", "kedarnath", "badrinath", "pandharpur"]);

const hexToRgb = (hex) => { const h = hex.replace("#", ""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
const mix = (a, b, t) => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
const pts = (points) => points.map((p) => p.join(",")).join(" ");
// react-native-svg on web turns onPress into onClick but also leaks responder props
// that React DOM warns about; use onClick directly on web.
const pressProps = (fn) => (Platform.OS === "web" ? { onClick: fn } : { onPress: fn });
const pathD = (points) => points.map((p, i) => (i === 0 ? "M" : "L") + p[0] + " " + p[1]).join(" ");

function snowCapPolygon(points, capFrac) {
  let minY = Infinity, maxY = -Infinity;
  for (const p of points) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  const capY = minY + (maxY - minY) * capFrac;
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const ain = a[1] <= capY, bin = b[1] <= capY;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (capY - a[1]) / (b[1] - a[1]);
      out.push([a[0] + (b[0] - a[0]) * t, capY]);
    }
  }
  return out;
}

// ---------- scenery ----------
function Tree({ o, env }) {
  const r = o.r, p = env.palette;
  const green = o.variant === "deodar" ? p.treeDeodar : o.variant === "rhodo" ? p.treeRhodo : o.variant === "banyan" ? "#3F6B45" : o.variant === "mango" ? "#4E7F48" : o.variant === "neem" ? "#6B9A58" : p.treePine;
  const snow = env.snowDust || 0;
  let canopy;
  if (o.variant === "pine" || o.variant === "deodar") {
    const layers = o.variant === "deodar" ? 4 : 3;
    const top = o.variant === "deodar" ? -r * 2.9 : -r * 2.5;
    const tris = [];
    for (let i = 0; i < layers; i++) {
      const f = i / layers, yTop = top + f * r * 1.5, yBase = yTop + r * 1.25, half = r * (0.55 + f * 0.55);
      tris.push(<Polygon key={i} points={`${-half},${yBase} 0,${yTop} ${half},${yBase}`} fill={green} stroke={OUT} strokeWidth={2.2} strokeLinejoin="round" />);
      if (snow > 0.25) {
        const sy = yTop + (yBase - yTop) * 0.42;
        tris.push(<Polygon key={"s" + i} points={`${-half * 0.62},${sy} 0,${yTop} ${half * 0.62},${sy}`} fill="#F8FBFD" opacity={Math.min(0.95, snow)} />);
      }
    }
    canopy = <G>{tris}</G>;
  } else if (o.variant === "rhodo") {
    canopy = (
      <G>
        <Circle cx={0} cy={-r * 1.45} r={r * 0.95} fill={green} stroke={OUT} strokeWidth={2.2} />
        {[[-0.45, -1.6], [0.35, -1.75], [0.05, -1.25], [-0.2, -1.95], [0.55, -1.35], [-0.6, -1.25]].map(([dx, dy], i) => <Circle key={i} cx={dx * r} cy={dy * r} r={r * 0.13} fill={p.rhodoFlower} />)}
        {snow > 0.25 ? <Ellipse cx={0} cy={-r * 2.15} rx={r * 0.62} ry={r * 0.24} fill="#F8FBFD" opacity={Math.min(0.9, snow)} /> : null}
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
      <G transform={`translate(0, ${-r * 0.75})`}>
        {canopy}
        {snow > 0.25 && o.variant !== "rhodo" && o.variant !== "pine" && o.variant !== "deodar" ? <Ellipse cx={0} cy={-r * 2.05} rx={r * 0.55} ry={r * 0.22} fill="#F8FBFD" opacity={Math.min(0.85, snow * 0.8)} /> : null}
      </G>
    </G>
  );
}

function Hut({ o, env }) {
  const w = o.w, h = o.h, snow = env.snowDust || 0;
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      <Ellipse cx={env.shadowDx || 0} cy={2} rx={w * 0.55} ry={h * 0.2} fill={`rgba(20,35,28,${env.shadowAlpha})`} />
      <Rect x={-w / 2} y={-h * 0.1} width={w} height={h * 0.6} rx={4} fill={env.palette.hutWall} stroke={OUT} strokeWidth={2.5} />
      <Polygon points={`${-w / 2 - 5},${-h * 0.08} 0,${-h * 0.62} ${w / 2 + 5},${-h * 0.08}`} fill={env.palette.hutRoof} stroke={OUT} strokeWidth={2.5} strokeLinejoin="round" />
      {snow > 0.25 ? <Polygon points={`${-w * 0.42},${-h * 0.16} 0,${-h * 0.58} ${w * 0.42},${-h * 0.16}`} fill="#F8FBFD" opacity={Math.min(0.95, snow)} /> : null}
      <Rect x={-w * 0.12} y={h * 0.16} width={w * 0.24} height={h * 0.34} rx={3} fill="#7A5230" stroke={OUT} strokeWidth={2} />
      <Rect x={w * 0.16} y={h * 0.08} width={w * 0.14} height={h * 0.14} fill="#F6D98A" />
    </G>
  );
}

function Rock({ o, env }) {
  const r = o.r, snow = env.snowDust || 0;
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      <Ellipse cx={env.shadowDx || 0} cy={2} rx={r * 1.05} ry={r * 0.35} fill={`rgba(20,35,28,${env.shadowAlpha})`} />
      <Path d={`M${-r} ${r * 0.35} Q${-r * 1.05} ${-r * 0.35} ${-r * 0.35} ${-r * 0.85} Q${r * 0.25} ${-r * 1.05} ${r * 0.8} ${-r * 0.45} Q${r * 1.1} ${r * 0.1} ${r * 0.85} ${r * 0.4} Z`} fill={env.palette.rock} stroke="#6F6A60" strokeWidth={2.2} />
      <Path d={`M${-r * 0.45} ${-r * 0.35} Q0 ${-r * 0.7} ${r * 0.35} ${-r * 0.4}`} stroke="rgba(255,255,255,0.45)" strokeWidth={2} fill="none" />
      {snow > 0.25 ? <Ellipse cx={0} cy={-r * 0.72} rx={r * 0.62} ry={r * 0.25} fill="#F8FBFD" opacity={Math.min(0.95, snow)} /> : null}
    </G>
  );
}

function Temple({ o, env }) {
  const w = o.w, h = o.h, p = env.palette, snow = env.snowDust || 0;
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
      {snow > 0.25 ? <Path d={`M${-w * 0.24} ${-h * 0.12} Q${-w * 0.18} ${-h * 0.34} ${-w * 0.05} ${-h * 0.45} L${w * 0.05} ${-h * 0.45} Q${w * 0.18} ${-h * 0.34} ${w * 0.24} ${-h * 0.12} Z`} fill="#F8FBFD" opacity={Math.min(0.9, snow)} /> : null}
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

function Grass({ o }) {
  const r = o.r;
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      {[-r * 0.6, -r * 0.2, r * 0.2, r * 0.6].map((dx, i) => <Path key={i} d={`M${dx} 0 Q${dx} ${-r * 0.7} ${dx + (i % 2 ? 2 : -2)} ${-r * 1.2}`} stroke="#5F8A4A" strokeWidth={2.2} strokeLinecap="round" fill="none" />)}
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

function Shrine({ o, env }) {
  const r = o.r || 32;
  const img = TEMPLE_IMAGES[o.img];
  return (
    <G transform={`translate(${o.x}, ${o.y})`}>
      <Ellipse cx={env.shadowDx || 0} cy={r * 0.9} rx={r * 0.95} ry={r * 0.28} fill={`rgba(20,35,28,${env.shadowAlpha + 0.05})`} />
      <Circle cx={0} cy={0} r={r + 4} fill="#FFFFFF" stroke={OUT} strokeWidth={2.6} />
      {img ? (
        <G clipPath={`url(#clip-${o.id})`}>
          <SvgImage href={img} x={-r} y={-r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid slice" />
        </G>
      ) : null}
      <Circle cx={0} cy={0} r={r} fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth={2} />
    </G>
  );
}

const Scenery = React.memo(function Scenery({ o, env, snowDust }) {
  const e = snowDust ? { ...env, snowDust } : env;
  switch (o.type) {
    case "tree": return <Tree o={o} env={e} />;
    case "hut": return <Hut o={o} env={e} />;
    case "rock": return <Rock o={o} env={e} />;
    case "temple": return <Temple o={o} env={e} />;
    case "arch": return <Arch o={o} env={e} />;
    case "bridge": return <Bridge o={o} env={e} />;
    case "grass": return <Grass o={o} env={e} />;
    case "flowers": return <Flowers o={o} env={e} />;
    case "shrine": return <Shrine o={o} env={e} />;
    default: return null;
  }
});

const sortY = (o) => (o.type === "bridge" ? (o.y1 + o.y2) / 2 : o.y ?? 0);

const MapView = forwardRef(function MapView({ yatra, km, lang, settings, timeState, gender, onStopPress, onStats }, ref) {
  const map = yatra.map, W = map.width, H = map.height, p = map.palette;
  const T = useMemo(() => makeT(lang), [lang]);
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const [cameraY, setCameraY] = useState(0);
  const [tick, setTick] = useState(0);
  const reduce = !!settings?.reduceMotion;
  const windOn = settings?.wind !== false && !reduce;
  const scale = layout.width > 0 ? layout.width / W : 1;
  const viewH = layout.height > 0 ? layout.height / scale : 800;
  const contentH = (H + 2 * CAMERA_MARGIN) * scale;
  const walker = useMemo(() => walkerPoint(yatra, km), [yatra, km]);
  const scrollRef = useRef(null);
  const camRef = useRef(0), targetRef = useRef(0), scaleRef = useRef(scale), viewHRef = useRef(viewH), followRef = useRef(true);
  camRef.current = cameraY; scaleRef.current = scale; viewHRef.current = viewH;

  function scrollToCam(y) {
    const c = clampCamera(y, H, viewH);
    targetRef.current = c;
    camRef.current = c;
    setCameraY(c);
    const sy = Math.max(0, (c + CAMERA_MARGIN) * scale);
    if (scrollRef.current && scrollRef.current.scrollTo) scrollRef.current.scrollTo({ y: sy, animated: false });
    return c;
  }

  // follow the walker when km or layout changes
  useEffect(() => {
    if (layout.width <= 0 || layout.height <= 0) return;
    followRef.current = true;
    scrollToCam(cameraForWalker(walker.y, viewH, H));
  }, [km, viewH, H, walker.y, layout.width, layout.height]);

  // smooth animation tick (wind, water) unless Reduce motion is on
  useEffect(() => {
    if (reduce) return undefined;
    const id = setInterval(() => setTick((x) => (x + 1) % 100000), 33);
    return () => clearInterval(id);
  }, [reduce]);

  const onScroll = (e) => {
    const y = e.nativeEvent.contentOffset.y;
    const cam = clampCamera(y / scale - CAMERA_MARGIN, H, viewH);
    if (Math.abs(cam - targetRef.current) > 3) followRef.current = false;
    camRef.current = cam;
    setCameraY(cam);
  };

  const cam = cameraInfo(cameraY, H, viewH);
  const cy = cam.cameraY;
  const t = reduce ? 0 : tick * 0.033;
  const time = timeState;
  const env = useMemo(() => ({ shadowAlpha: time.shadowAlpha, shadowDx: ((time.sun ? time.sun.x : 0.5) - 0.5) * 16, palette: p }), [time.shadowAlpha, time.sun, p]);
  const waterRgb = mix(hexToRgb(p.water), time.waterRgb, 0.5), waterDeep = mix(hexToRgb(p.waterDeep), time.waterRgb, 0.45);
  const viewTop = cy - 160, viewBottom = cy + viewH + 160;
  const objects = useMemo(() => [...map.objects].sort((a, b) => sortY(a) - sortY(b)), [map]);
  const drawn = useMemo(() => objects.filter((o) => sortY(o) >= viewTop && sortY(o) <= viewBottom), [objects, viewTop, viewBottom]);
  const groundFade = rgbCss(mix(hexToRgb(p.grassAlt), time.lightRgb, 0.25));
  const snowLine = map.snowLine || 520, alpineLine = map.alpineLine || 1100;
  const snowAt = (y) => {
    if (map.theme !== "himalaya") return 0;
    if (y <= snowLine) return 1;
    if (y <= snowLine + (alpineLine - snowLine) * 0.45) return 0.85;
    if (y <= alpineLine) return 0.45;
    return 0;
  };
  const snowPatches = useMemo(() => {
    if (map.theme !== "himalaya") return [];
    const out = [];
    for (let i = 0; i < 42; i++) {
      const x = (i * 137 + 53) % W;
      const y = snowLine + ((i * 97 + 31) % Math.max(1, alpineLine - snowLine + 160));
      out.push({ x, y, rx: 22 + (i % 4) * 15, ry: 8 + (i % 3) * 6, op: 0.35 + (i % 3) * 0.18 });
    }
    return out;
  }, [map, W, snowLine, alpineLine]);

  useImperativeHandle(ref, () => ({
    setCamera(y) { followRef.current = false; return scrollToCam(y); },
    recenter() { followRef.current = true; scrollToCam(cameraForWalker(walker.y, viewH, H)); },
    getCamera() { return cameraInfo(camRef.current, H, viewHRef.current); },
    getStats() {
      const c = cameraInfo(camRef.current, H, viewHRef.current);
      return { mapId: yatra.id, cameraY: c.cameraY, min: c.min, max: c.max, viewH: viewHRef.current, scale: scaleRef.current, width: layout.width, height: layout.height, tilesRendered: 1, segmentsRendered: 1, mirrored: false, repeated: false, beyondEnd: c.beyondEnd, beyondStart: c.beyondStart, objectsDrawn: drawn.length };
    },
  }));

  useEffect(() => {
    if (onStats) onStats({ mapId: yatra.id, cameraY: cy, min: cam.min, max: cam.max, viewH, scale, width: layout.width, height: layout.height, tilesRendered: 1, segmentsRendered: 1, mirrored: false, repeated: false, beyondEnd: cam.beyondEnd, beyondStart: cam.beyondStart, objectsDrawn: drawn.length });
  }, [cy, viewH, scale, layout.width, layout.height, yatra.id]);

  const shrines = drawn.filter((o) => o.type === "shrine");
  const labelData = yatra.waypoints.map((wp, i) => {
    const stop = yatra.stops[i] || { key: "stop." + wp.id, name: [wp.id, wp.id] };
    const name = stopName(stop, lang);
    const dist = Math.max(0, wp.km - km);
    const distText = dist >= 1 ? String(Math.round(dist)) : String(Math.round(dist * 10) / 10);
    const text = `${name} · ${localizeDigits(lang, distText)} ${T("km")}`;
    const width = labelWidth(wp);
    const rect = waypointLabelRect(wp);
    const x1 = wp.labelSide === "left" ? wp.x - 40 - width : wp.x + 40;
    return { wp, i, name, text, width, rect, x1, reached: km >= wp.km - 0.001, isDham: DHAMS.has(wp.id) };
  });

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setLayout({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {layout.width > 0 && layout.height > 0 ? (
        <ScrollView
          ref={scrollRef}
          testID="map-scroll"
          style={{ flex: 1 }}
          contentContainerStyle={{ height: contentH }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          bounces={false}
          nestedScrollEnabled
        >
          <Svg width={layout.width} height={contentH} viewBox={`0 ${-CAMERA_MARGIN} ${W} ${H + 2 * CAMERA_MARGIN}`} testID="map-svg">
            <Defs>
              <LinearGradient id="skyGrad" gradientUnits="userSpaceOnUse" x1="0" y1={-CAMERA_MARGIN} x2="0" y2="0">
                <Stop offset="0" stopColor={time.skyTop} stopOpacity="1" />
                <Stop offset="1" stopColor={time.skyBottom} stopOpacity="1" />
              </LinearGradient>
              {shrines.map((o) => (
                <ClipPath key={o.id} id={`clip-${o.id}`}>
                  <Circle cx={0} cy={0} r={o.r || 32} />
                </ClipPath>
              ))}
            </Defs>
            {/* calm sky fade past the end */}
            <Rect x={0} y={-CAMERA_MARGIN} width={W} height={CAMERA_MARGIN + 2} fill="url(#skyGrad)" />
            {time.starAlpha > 0.02 ? Array.from({ length: 46 }, (_, i) => <Circle key={i} cx={(i * 137 + 53) % W} cy={-CAMERA_MARGIN + ((i * 71 + 17) % CAMERA_MARGIN)} r={1 + (i % 3) * 0.5} fill="#FFFFFF" opacity={Math.min(1, time.starAlpha)} />) : null}
            {time.sun && time.sun.visible ? (
              <G>
                <Circle cx={time.sun.x * W} cy={-CAMERA_MARGIN * (0.15 + 0.7 * time.sun.y)} r={34} fill={time.sun.type === "sun" ? "rgba(255,225,150,0.28)" : "rgba(220,230,255,0.22)"} />
                <Circle cx={time.sun.x * W} cy={-CAMERA_MARGIN * (0.15 + 0.7 * time.sun.y)} r={17} fill={time.sun.type === "sun" ? "#FFE08A" : "#EEF2FF"} />
                {time.sun.type === "moon" ? <Circle cx={time.sun.x * W + 7} cy={-CAMERA_MARGIN * (0.15 + 0.7 * time.sun.y) - 4} r={14} fill={time.skyTop} /> : null}
              </G>
            ) : null}
            {/* ground fade past the start */}
            <Rect x={0} y={H} width={W} height={CAMERA_MARGIN + 4} fill={groundFade} />
            <Rect x={0} y={0} width={W} height={H} fill={p.grass} />
            {/* terrain: solid alpine + real snowfield on the high Himalaya maps */}
            {(map.terrain || []).map((z, i) => {
              if (z.type === "snowfield") return <Polygon key={i} points={pts(z.points)} fill={p.snow} opacity={0.98} />;
              if (z.type === "alpine") return <Polygon key={i} points={pts(z.points)} fill={p.alpine} opacity={0.85} />;
              return <Polygon key={i} points={pts(z.points)} fill={p.grassAlt} opacity={0.55} />;
            })}
            {/* snow patches scattered through the transition zone */}
            {snowPatches.map((s, i) => <Ellipse key={i} cx={s.x} cy={s.y} rx={s.rx} ry={s.ry} fill={p.snow} opacity={s.op} />)}
            {/* mountains with solid snow caps */}
            {(map.mountains || []).map((m) => (
              <G key={m.id}>
                <Polygon points={pts(m.points)} fill={m.layer === "far" ? p.mountainFar : p.mountainNear} stroke="rgba(60,80,100,0.18)" strokeWidth={2} />
                {m.snowCap ? <Polygon points={pts(snowCapPolygon(m.points, 0.62))} fill={p.snowCap} /> : null}
              </G>
            ))}
            {/* water */}
            {map.water.map((w) => {
              if (w.type === "river") {
                const width = w.width, d = pathD(w.points);
                return (
                  <G key={w.id}>
                    <Path d={d} stroke={p.shore} strokeWidth={width + 10} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    <Path d={d} stroke={rgbCss(waterRgb)} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    <Path d={d} stroke={rgbCss(waterDeep, 0.55)} strokeWidth={width * 0.45} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    {!reduce ? <Path d={d} stroke="rgba(255,255,255,0.30)" strokeWidth={Math.max(2, width * 0.12)} strokeDasharray="22 46" strokeDashoffset={-t * 18} strokeLinecap="round" fill="none" /> : null}
                    {!reduce ? <Path d={d} stroke="rgba(255,255,255,0.18)" strokeWidth={Math.max(1.5, width * 0.08)} strokeDasharray="10 58" strokeDashoffset={-t * 12} strokeLinecap="round" fill="none" /> : null}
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
            {drawn.map((o) => <Scenery key={o.id} o={o} env={env} snowDust={snowAt(sortY(o))} />)}
            {/* waypoint markers (under the walker so the avatar stands on the point) */}
            {labelData.map(({ wp, i, reached, isDham }) => (
              <G key={wp.id} {...pressProps(() => reached && onStopPress && onStopPress(i))}>
                <Circle cx={wp.x} cy={wp.y} r={11} fill={reached ? "#1E5B43" : "#FFFFFF"} stroke={isDham ? "#E8871E" : "#1E5B43"} strokeWidth={3} />
                {reached ? <Circle cx={wp.x} cy={wp.y} r={4} fill="#FFFFFF" /> : null}
              </G>
            ))}
            {/* walker: feet anchored on the path, no walking animation */}
            <Ellipse cx={walker.x} cy={walker.y + 4} rx={26} ry={8} fill={`rgba(20,35,28,${time.shadowAlpha + 0.04})`} />
            <G transform={`translate(${walker.x}, ${walker.y})`}>
              {gender === "male" ? (
                <G transform="translate(-36, -170)">
                  <MaleAvatar width={72} height={176} />
                </G>
              ) : (
                <SvgImage href={WALKER} x={-36} y={-170} width={72} height={176} preserveAspectRatio="xMidYMid meet" />
              )}
            </G>
            {/* waypoint labels with distance from the walker */}
            {labelData.map(({ wp, i, text, width, rect, x1, reached }) => (
              <G key={wp.id} {...pressProps(() => reached && onStopPress && onStopPress(i))}>
                <Rect x={x1} y={rect.y1} width={width} height={rect.y2 - rect.y1} rx={12} fill="rgba(255,255,255,0.93)" stroke={DHAMS.has(wp.id) ? "#E8B27A" : "#C9DCCF"} strokeWidth={1.5} />
                <SvgText x={x1 + width / 2} y={wp.y + 6} fontSize={18} fontWeight="600" fill="#1B3A2C" textAnchor="middle">{text}</SvgText>
              </G>
            ))}
            {/* wind streaks and drifting leaves (smooth 30 fps) */}
            {windOn ? (
              <G>
                {Array.from({ length: 6 }, (_, i) => {
                  const x = ((i * 211 + t * (22 + i * 5)) % (W + 240)) - 120, y = cy + ((i * 173 + 60) % Math.max(1, viewH)), len = 70 + (i % 3) * 34;
                  return <Path key={i} d={`M${x} ${y} Q${x + len / 2} ${y - 5} ${x + len} ${y}`} stroke="#FFFFFF" strokeWidth={2.5} opacity={0.05 + (i % 2) * 0.03} fill="none" strokeLinecap="round" />;
                })}
                {Array.from({ length: 4 }, (_, i) => {
                  const x = ((i * 263 + t * (26 + i * 5)) % (W + 120)) - 60, y = cy + ((i * 197 + t * 10) % Math.max(1, viewH));
                  return <Ellipse key={i} cx={x} cy={y} rx={7} ry={3.2} fill="rgba(110,140,80,0.55)" transform={`rotate(${(t * 70 + i * 40) % 360}, ${x}, ${y})`} />;
                })}
              </G>
            ) : null}
            {/* time-of-day light tint over the map */}
            <Rect x={0} y={0} width={W} height={H} fill={rgbCss(time.lightRgb)} opacity={time.lightAlpha} />
          </Svg>
        </ScrollView>
      ) : null}
    </View>
  );
});

export default MapView;
