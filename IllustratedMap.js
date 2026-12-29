// Old illustrated map (map.jpg / kedarnath_map.jpg) with the stop art, labels and the
// walker. Used for both Pandharpur Wari and Kedarnath Yatra. The map scrolls inside a
// ScrollView and follows the walker; the top card and footer live in App.js.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { localizeDigits, makeT } from "./i18n";
import { stopName } from "./i18n_extra";
import { MAP_DECOR } from "./mapDecor";
import MaleAvatar from "./MaleAvatar";

const GREEN = "#1E5B43", SAFFRON = "#FFB347", INK = "#1F2A24";
const WALKER = require("./assets/wari/walker.png");
const TOP_PAD = 110; // map units of space above the map image

// Where the walker stands on the road for a given distance
function roadPoint(stops, km) {
  let i = 0;
  while (i < stops.length - 2 && km >= stops[i + 1].km) i++;
  const a = stops[i], b = stops[i + 1];
  const t = Math.min(1, Math.max(0, (km - a.km) / (b.km - a.km)));
  const u = 1 - t;
  const mix = (p0, p1, p2, p3) => u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  return { x: mix(a.x, a.x, b.x, b.x), y: mix(a.y, a.y - 55, b.y + 55, b.y), t };
}

// Looping river wave frames drawn over the map image (only this small component re-renders)
function RiverFrames({ frames, style }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!frames || frames.length < 2) return undefined;
    const id = setInterval(() => setI((v) => (v + 1) % frames.length), 160);
    return () => clearInterval(id);
  }, [frames]);
  if (!frames || !frames.length) return null;
  return <Image source={frames[i % frames.length]} style={style} resizeMode="stretch" />;
}

// Gentle falling snow for the Kedarnath map (separate component so only the snow re-renders)
function SnowOverlay({ s }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 100000), 90);
    return () => clearInterval(id);
  }, []);
  const flakes = useMemo(() => Array.from({ length: 26 }, (_, i) => ({
    x: (i * 137 + 23) % 360,
    speed: 0.5 + (i % 5) * 0.22,
    start: (i * 211) % 1500,
    r: 1.4 + (i % 3) * 0.8,
    sway: 4 + (i % 4) * 2,
  })), []);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      {flakes.map((f, i) => {
        const y = (f.start + tick * f.speed) % 1500;
        const x = f.x + Math.sin((tick + i * 37) / 26) * f.sway;
        const d = f.r * 2 * s;
        return <View key={i} style={{ position: "absolute", left: x * s, top: (y + TOP_PAD) * s, width: d, height: d, borderRadius: d / 2, backgroundColor: "rgba(255,255,255,0.9)" }} />;
      })}
    </View>
  );
}

export default function IllustratedMap({ yatra, km, lang, gender, reduceMotion, onStopPress }) {
  const { width, height } = useWindowDimensions();
  const scroll = useRef(null);
  const T = useMemo(() => makeT(lang), [lang]);
  const N = (n) => localizeDigits(lang, n);
  const STOPS = yatra.stops;
  const s = width / 360;
  const place = (x, y, w, h) => ({ position: "absolute", left: x * s, top: (y + TOP_PAD) * s, width: w * s, height: h * s });
  const walker = roadPoint(STOPS, km);
  const walkerX = walker.x - 52 - 48 * Math.max(0, (walker.t - 0.8) / 0.2);
  const next = STOPS.findIndex((stop) => stop.km > km);
  const follow = () => scroll.current?.scrollTo({ y: (walker.y + TOP_PAD) * s - height * 0.45, animated: false });
  const decor = MAP_DECOR[yatra.id] || [];
  // Decorations are drawn on the main map and on the flipped copies above/below it.
  // offset = 0 for the main map, 1.5 for the top copy, 2998.5 for the bottom copy.
  const decorLayer = (offset, flip) => decor.map((d, i) => (
    <Image
      key={`decor-${i}`}
      source={d.img}
      resizeMode="contain"
      style={[place(d.x - d.w / 2, flip ? offset - d.y - d.h / 2 : d.y - d.h / 2, d.w, d.h), flip && { transform: [{ scaleY: -1 }] }]}
    />
  ));

  useEffect(() => { follow(); }, [km, s, height]);

  return (
    <ScrollView ref={scroll} onContentSizeChange={follow} showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
      <View style={{ height: 1800 * s, overflow: "hidden" }}>
        {/* The map, with flipped copies above and below */}
        <Image source={yatra.map} style={[place(0, -1498.5, 360, 1500), { transform: [{ scaleY: -1 }] }]} />
        <Image source={yatra.map} style={[place(0, 1498.5, 360, 1500), { transform: [{ scaleY: -1 }] }]} />
        <Image source={yatra.map} style={place(0, 0, 360, 1500)} />
        {decorLayer(1.5, true)}
        {decorLayer(2998.5, true)}
        {decorLayer(0, false)}
        {!reduceMotion ? <RiverFrames frames={yatra.riverFrames} style={place(0, 0, 360, 1500)} /> : null}

        {STOPS.map((stop, i) => {
          const done = stop.km <= km;
          const size = i === STOPS.length - 1 ? 136 : 76;
          const lx = stop.x < 190 ? stop.x + 28 : stop.x - 146;
          const ly = i === next ? stop.y - 58 : i === next - 1 ? stop.y + 8 : stop.y - 8;
          return (
            <View key={stop.key}>
              <View style={[place(stop.x - 24, stop.y - 24, 48, 48), styles.circle, { borderRadius: 24 * s }, done && { backgroundColor: GREEN }]} />
              <Image source={stop.art} resizeMode="contain" style={place(stop.x - size / 2, stop.y - (size === 76 ? 62 : 108), size, size)} />
              <Pressable onPress={() => done && onStopPress && onStopPress(i)} style={[place(lx, ly, 118, 42), styles.label, done && styles.labelDone, i === next && styles.labelNext]}>
                <Text style={[styles.labelName, done && styles.white, { fontSize: 15 * s }]} numberOfLines={1}>{stopName(stop, lang)}</Text>
                <Text style={[done && styles.white, { fontSize: 9 * s }]}>
                  {i === next ? `${N(Math.ceil(stop.km - km))} ${T("kmToGo")}` : `${done ? "✓ " : ""}${N(stop.km)} ${T("km")}`}
                </Text>
              </Pressable>
            </View>
          );
        })}

        <View style={[place(walkerX + 3, walker.y + 12, 60, 20), styles.ring]} />
        {gender === "male" ? (
          <View style={place(walkerX, walker.y - 74, 66, 100)}>
            <MaleAvatar width={66 * s} height={100 * s} />
          </View>
        ) : (
          <Image source={WALKER} resizeMode="contain" style={place(walkerX, walker.y - 74, 66, 100)} />
        )}

        {yatra.id === "kedarnath" && !reduceMotion ? <SnowOverlay s={s} /> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  white: { color: "white" },
  circle: { backgroundColor: "white", borderWidth: 3, borderColor: "white" },
  label: { backgroundColor: "white", borderRadius: 10, borderWidth: 2, borderColor: "white", alignItems: "center", justifyContent: "center" },
  labelDone: { backgroundColor: GREEN },
  labelNext: { backgroundColor: SAFFRON, borderColor: INK, borderWidth: 3 },
  labelName: { fontWeight: "bold", color: INK },
  ring: { backgroundColor: SAFFRON, borderColor: "white", borderWidth: 3, borderRadius: 100 },
});
