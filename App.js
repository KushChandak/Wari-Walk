import { useEffect, useRef, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { STOPS } from "./stops";

const GREEN = "#1E5B43", SAFFRON = "#FFB347", INK = "#1F2A24";
const MAP = require("./assets/wari/map.jpg");
const WALKER = require("./assets/wari/walker.png");
const END = STOPS[STOPS.length - 1].km;
const FAMILY = [
  { name: ["स्नेहा", "Sneha"], role: ["नात", "Granddaughter"], km: 82, color: SAFFRON },
  { name: ["अमोल", "Amol"], role: ["मुलगा", "Son"], km: 68, color: "#9CCBE0" },
];

// Where the walker stands on the road for a given distance
function roadPoint(km) {
  let i = 0;
  while (i < STOPS.length - 2 && km >= STOPS[i + 1].km) i++;
  const a = STOPS[i], b = STOPS[i + 1];
  const t = Math.min(1, (km - a.km) / (b.km - a.km));
  const u = 1 - t;
  const mix = (p0, p1, p2, p3) => u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  return { x: mix(a.x, a.x, b.x, b.x), y: mix(a.y, a.y - 55, b.y + 55, b.y), t };
}

export default function App() {
  // State: when any of these change, the screen redraws
  const [km, setKm] = useState(65);
  const [mr, setMr] = useState(true);
  const [tab, setTab] = useState(0);
  const [card, setCard] = useState(null);
  const [walking, setWalking] = useState(false);
  const scroll = useRef(null);
  const { width, height } = useWindowDimensions();

  const lang = mr ? 0 : 1;
  const T = (m, e) => (mr ? m : e);
  const N = (n) => (mr ? String(n).replace(/\d/g, (d) => "०१२३४५६७८९"[d]) : String(n));
  const next = STOPS.findIndex((s) => s.km > km); // -1 when finished
  const steps = Math.round(6240 + ((km - 65) / 9) * 6060); // sample number for now

  // Map units (360 wide) to screen pixels
  const s = width / 360;
  const place = (x, y, w, h) => ({ position: "absolute", left: x * s, top: (y + 110) * s, width: w * s, height: h * s });
  const walker = roadPoint(km);
  const walkerX = walker.x - 52 - 48 * Math.max(0, (walker.t - 0.8) / 0.2);
  const follow = () => scroll.current?.scrollTo({ y: (walker.y + 110) * s - height * 0.45, animated: false });

  // Demo: walk to the next stop, a little every 30 ms
  useEffect(() => {
    if (!walking) return;
    const goal = STOPS[next].km;
    const timer = setInterval(() => {
      setKm((old) => Math.min(goal, old + 0.2));
    }, 30);
    return () => clearInterval(timer);
  }, [walking]);

  useEffect(() => {
    follow();
    const reached = STOPS.findIndex((stop) => stop.km === km);
    if (walking && reached >= 0) {
      setWalking(false);
      setCard(reached);
    }
  }, [km]);

  function mapScreen() {
    return (
      <View style={{ flex: 1 }}>
        <ScrollView ref={scroll} onContentSizeChange={follow} showsVerticalScrollIndicator={false}>
          <View style={{ height: 1800 * s, overflow: "hidden" }}>
            {/* The map, with flipped copies above and below */}
            <Image source={MAP} style={[place(0, -1498.5, 360, 1500), { transform: [{ scaleY: -1 }] }]} />
            <Image source={MAP} style={[place(0, 1498.5, 360, 1500), { transform: [{ scaleY: -1 }] }]} />
            <Image source={MAP} style={place(0, 0, 360, 1500)} />

            {STOPS.map((stop, i) => {
              const done = stop.km <= km;
              const size = i === STOPS.length - 1 ? 136 : 76;
              const lx = stop.x < 190 ? stop.x + 28 : stop.x - 146;
              const ly = i === next ? stop.y - 58 : i === next - 1 ? stop.y + 8 : stop.y - 8;
              return (
                <View key={stop.name[1]}>
                  <View style={[place(stop.x - 24, stop.y - 24, 48, 48), styles.circle, { borderRadius: 24 * s }, done && { backgroundColor: GREEN }]} />
                  <Image source={stop.art} resizeMode="contain" style={place(stop.x - size / 2, stop.y - (size === 76 ? 62 : 108), size, size)} />
                  <Pressable onPress={() => done && setCard(i)} style={[place(lx, ly, 118, 42), styles.label, done && styles.labelDone, i === next && styles.labelNext]}>
                    <Text style={[styles.labelName, done && styles.white, { fontSize: 15 * s }]}>{stop.name[lang]}</Text>
                    <Text style={[done && styles.white, { fontSize: 9 * s }]}>
                      {i === next ? `${N(Math.ceil(stop.km - km))} ${T("किमी बाकी", "km to go")}` : `${done ? "✓ " : ""}${N(stop.km)} ${T("किमी", "km")}`}
                    </Text>
                  </Pressable>
                </View>
              );
            })}

            <View style={[place(walkerX + 3, walker.y + 12, 60, 20), styles.ring]} />
            <Image source={WALKER} resizeMode="contain" style={place(walkerX, walker.y - 74, 66, 100)} />
          </View>
        </ScrollView>

        <View style={styles.top}>
          <Pressable onPress={() => setCard("about")}><Text style={styles.info}>ⓘ</Text></Pressable>
          <View style={{ alignItems: "center" }}>
            <Text style={styles.topText}>{next < 0 ? T("वारी पूर्ण!", "Wari complete!") : `${T("पुढचे गाव", "Next village")}: ${STOPS[next].name[lang]}`}</Text>
            <Text style={styles.topText}>{N(Math.floor(km))}/{N(END)} {T("किमी", "km")}</Text>
          </View>
          <Text style={styles.topText}>🚩{N(12)}{"\n"}{T("दिवस", "days")}</Text>
        </View>

        <View style={styles.footer} pointerEvents="box-none">
          <View style={styles.pill}>
            <Text style={styles.steps}>👣 {N(steps)} <Text style={styles.small}>{T("पावले आज", "steps today")}</Text></Text>
          </View>
          <Pressable style={styles.lang} onPress={() => setMr(!mr)}><Text style={styles.greenText}>{T("EN", "म")}</Text></Pressable>
          <Pressable style={styles.demo} onPress={() => next >= 0 && setWalking(true)}><Text>{T("डेमो: चालत राहा", "Demo: walk ahead")}</Text></Pressable>
        </View>
      </View>
    );
  }

  function storyScreen() {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.heading}>{T("गोष्टी आणि शिक्के", "Stories and stamps")}</Text>
        {STOPS.map((stop, i) => {
          const open = stop.km <= km;
          return (
            <Pressable key={stop.name[1]} disabled={!open} onPress={() => setCard(i)} style={[styles.row, !open && { opacity: 0.4 }]}>
              <Image source={stop.art} resizeMode="contain" style={{ width: 56, height: 56 }} />
              <Text style={styles.rowName}>{stop.name[lang]}</Text>
              <Text>{open ? "▶" : "🔒"}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }

  function dindiScreen() {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.heading}>{T("आपली दिंडी", "Our dindi")}</Text>
        <View style={styles.total}>
          <Text style={styles.white}>{T("आपण मिळून चाललो", "Walked together")}</Text>
          <Text style={[styles.white, styles.totalKm]}>{N(Math.floor(km) + FAMILY[0].km + FAMILY[1].km)} {T("किमी", "km")}</Text>
        </View>
        {FAMILY.map((f) => (
          <View key={f.name[1]} style={styles.member}>
            <View style={styles.row2}>
              <View style={[styles.avatar, { backgroundColor: f.color }]}><Text style={styles.labelName}>{f.name[lang][0]}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{f.name[lang]}</Text>
                <Text>{f.role[lang]}</Text>
              </View>
              <Text style={styles.rowName}>{N(f.km)} {T("किमी", "km")}</Text>
            </View>
            <View style={styles.bar}><View style={[styles.fill, { width: `${(f.km / END) * 100}%` }]} /></View>
          </View>
        ))}
      </ScrollView>
    );
  }

  const tabs = [["🚶", "वारी", "Walk"], ["📖", "गोष्टी", "Stories"], ["👪", "दिंडी", "Dindi"]];

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      {tab === 0 ? mapScreen() : tab === 1 ? storyScreen() : dindiScreen()}

      <View style={styles.tabs}>
        {tabs.map(([icon, m, e], i) => (
          <Pressable key={e} style={[styles.tab, tab === i && { backgroundColor: GREEN }]} onPress={() => setTab(i)}>
            <Text style={{ fontSize: 24 }}>{icon}</Text>
            <Text style={tab === i && styles.white}>{T(m, e)}</Text>
          </Pressable>
        ))}
      </View>

      {/* Card that slides up for a story, or for About */}
      <Modal visible={card !== null} transparent animationType="slide" onRequestClose={() => setCard(null)}>
        <View style={styles.shade}>
          <View style={styles.sheet}>
            {card === "about" ? (
              <Text style={styles.story}>Art: AI generated, Microsoft Fluent Emoji (MIT). Map: @svg-maps/india (CC BY 4.0).</Text>
            ) : card !== null && (
              <>
                <Image source={STOPS[card].art} resizeMode="contain" style={{ width: 170, height: 170 }} />
                <Text style={styles.heading}>{STOPS[card].name[lang]}</Text>
                <Text style={styles.story}>{STOPS[card].story[lang]}</Text>
              </>
            )}
            <Pressable style={styles.close} onPress={() => setCard(null)}><Text style={[styles.white, styles.rowText]}>{T("बंद करा", "Close")}</Text></Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// Styles work like CSS, written as JavaScript objects
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "white" },
  white: { color: "white" },
  circle: { backgroundColor: "white", borderWidth: 3, borderColor: "white" },
  label: { backgroundColor: "white", borderRadius: 10, borderWidth: 2, borderColor: "white", alignItems: "center", justifyContent: "center" },
  labelDone: { backgroundColor: GREEN },
  labelNext: { backgroundColor: SAFFRON, borderColor: INK, borderWidth: 3 },
  labelName: { fontWeight: "bold", color: INK, fontSize: 20 },
  ring: { backgroundColor: SAFFRON, borderColor: "white", borderWidth: 3, borderRadius: 100 },
  top: { position: "absolute", top: (StatusBar.currentHeight || 40) + 8, left: 12, right: 12, backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 20, padding: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  info: { fontSize: 26, color: GREEN },
  topText: { fontSize: 16, fontWeight: "bold", color: INK, textAlign: "center" },
  footer: { position: "absolute", bottom: 8, left: 12, right: 12, alignItems: "center", gap: 8 },
  pill: { backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 40, paddingHorizontal: 20 },
  steps: { fontSize: 36, fontWeight: "bold", color: INK },
  small: { fontSize: 16 },
  lang: { alignSelf: "flex-end", backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 8 },
  greenText: { color: GREEN, fontWeight: "bold" },
  demo: { backgroundColor: "white", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 4 },
  tabs: { flexDirection: "row", borderTopWidth: 2, borderColor: GREEN, paddingBottom: 24 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8 },
  page: { padding: 18, paddingTop: (StatusBar.currentHeight || 40) + 16, gap: 10 },
  heading: { fontSize: 26, fontWeight: "bold", color: INK, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, borderWidth: 2, borderColor: GREEN, borderRadius: 18, padding: 8 },
  rowName: { flex: 1, fontSize: 19, fontWeight: "bold", color: INK },
  rowText: { fontSize: 19, fontWeight: "bold" },
  total: { backgroundColor: GREEN, borderRadius: 22, padding: 14, alignItems: "center" },
  totalKm: { fontSize: 40, fontWeight: "bold" },
  member: { borderWidth: 2, borderColor: "#d5ddd6", borderRadius: 22, padding: 12, gap: 10 },
  row2: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  bar: { height: 10, borderRadius: 5, backgroundColor: "#ddd", overflow: "hidden" },
  fill: { height: 10, backgroundColor: GREEN },
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0006" },
  sheet: { backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, alignItems: "center", gap: 10 },
  story: { fontSize: 18, textAlign: "center", color: INK },
  close: { alignSelf: "stretch", alignItems: "center", backgroundColor: GREEN, borderRadius: 30, padding: 14 },
});
