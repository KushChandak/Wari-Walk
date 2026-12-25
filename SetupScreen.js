// First-launch setup screen: choose language and pilgrimage, then start the Wari.
// UI matches the wari-walk-setup.html mockup.
import { useEffect, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { useFonts } from "expo-font";

const GREEN = "#1E5B43";
const ORANGE = "#E8751A";
const INK = "#14241C";
const WALKER = require("./assets/wari/setup-walker.png");
const TEMPLE = require("./assets/wari/setup-temple.png");

const S = {
  mr: {
    t: "राम कृष्ण हरी!",
    l: "भाषा निवडा",
    p: "यात्रा निवडा",
    pn: "पंढरपूर वारी",
    pd: "आळंदी ते पंढरपूर",
    k: "केदारनाथ: लवकरच",
    v: "वैष्णोदेवी: लवकरच",
    go: "वारी सुरू करा",
    no: "आधी यात्रा निवडा",
    dt: "चला माऊली!",
    dp: "तुमची पंढरपूर वारी सुरू झाली.",
    back: "मागे",
  },
  en: {
    t: "Ram Krishna Hari!",
    l: "Choose your language",
    p: "Choose your pilgrimage",
    pn: "Pandharpur Wari",
    pd: "Alandi to Pandharpur",
    k: "Kedarnath: coming soon",
    v: "Vaishno Devi: coming soon",
    go: "Start walking",
    no: "Choose a pilgrimage",
    dt: "Let’s go!",
    dp: "Your Pandharpur Wari has started.",
    back: "Back",
  },
};

export default function SetupScreen({ mr, setMr, onFinish }) {
  const [fontsLoaded, fontError] = useFonts({
    Baloo2_500Medium: require("./assets/fonts/Baloo2_500Medium.ttf"),
    Baloo2_700Bold: require("./assets/fonts/Baloo2_700Bold.ttf"),
    Baloo2_800ExtraBold: require("./assets/fonts/Baloo2_800ExtraBold.ttf"),
  });
  const [picked, setPicked] = useState(false);
  const [done, setDone] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (!fontsLoaded && !fontError) return <View style={styles.screen} />;

  const t = mr ? S.mr : S.en;

  function start() {
    if (!picked) return;
    setDone(true);
    clearTimeout(timer.current);
    // Show the "चला माऊली!" confirmation, then enter the app
    timer.current = setTimeout(() => onFinish?.(), 3000);
  }

  function back() {
    clearTimeout(timer.current);
    setDone(false);
  }

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <ScrollView style={styles.main} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>{t.t}</Text>
          <Image source={WALKER} style={styles.headerImg} resizeMode="contain" />
        </View>

        <Text style={styles.h2}>{t.l}</Text>
        <View style={styles.langs}>
          <Pressable style={[styles.langBtn, mr && styles.selected]} onPress={() => setMr(true)}>
            {mr && <View style={styles.selectedInner} pointerEvents="none" />}
            <Text style={styles.langText}>मराठी</Text>
          </Pressable>
          <Pressable style={[styles.langBtn, !mr && styles.selected]} onPress={() => setMr(false)}>
            {!mr && <View style={styles.selectedInner} pointerEvents="none" />}
            <Text style={styles.langText}>English</Text>
          </Pressable>
        </View>

        <Text style={styles.h2}>{t.p}</Text>
        <Pressable style={[styles.panBtn, picked && styles.selected]} onPress={() => setPicked(true)}>
          {picked && <View style={styles.selectedInner} pointerEvents="none" />}
          <Image source={TEMPLE} style={styles.panImg} resizeMode="contain" />
          <Text style={styles.panName}>{t.pn}</Text>
          <Text style={styles.panSub}>{t.pd}</Text>
        </Pressable>
        <View style={styles.soon}><Text style={styles.soonText}>{t.k}</Text></View>
        <View style={styles.soon}><Text style={styles.soonText}>{t.v}</Text></View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={[styles.goBtn, !picked && styles.goDisabled]} disabled={!picked} onPress={start}>
          <Text style={styles.goText}>{picked ? t.go : t.no}</Text>
        </Pressable>
      </View>

      {done && (
        <View style={styles.done}>
          <Image source={WALKER} style={styles.doneImg} resizeMode="contain" />
          <Text style={styles.doneTitle}>{t.dt}</Text>
          <Text style={styles.doneText}>{t.dp}</Text>
          <Pressable style={styles.backBtn} onPress={back}>
            <Text style={styles.backText}>{t.back}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff" },
  main: { flex: 1 },
  content: { paddingTop: 26, paddingHorizontal: 20, paddingBottom: 10 },
  header: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  title: { fontFamily: "Baloo2_700Bold", fontSize: 34, lineHeight: 39, color: GREEN, flexShrink: 1 },
  headerImg: { height: 130, width: 53 },
  h2: { fontFamily: "Baloo2_700Bold", fontSize: 23, marginTop: 18, marginBottom: 8, color: INK },
  langs: { flexDirection: "row", gap: 12 },
  langBtn: { flex: 1, height: 68, alignItems: "center", justifyContent: "center", backgroundColor: "#fff", borderWidth: 3, borderColor: "#cfd8d3", borderRadius: 18 },
  langText: { fontFamily: "Baloo2_700Bold", fontSize: 28, color: INK },
  selected: { borderColor: GREEN, backgroundColor: "#eaf3ee" },
  selectedInner: { position: "absolute", top: 2, left: 2, right: 2, bottom: 2, borderWidth: 2, borderColor: GREEN, borderRadius: 13 },
  panBtn: { width: "100%", padding: 12, alignItems: "center", backgroundColor: "#fff", borderWidth: 3, borderColor: "#cfd8d3", borderRadius: 18 },
  panImg: { height: 150, width: 178 },
  panName: { fontFamily: "Baloo2_700Bold", fontSize: 27, color: INK, textAlign: "center" },
  panSub: { fontFamily: "Baloo2_500Medium", fontSize: 19, color: INK, textAlign: "center" },
  soon: { marginTop: 10, borderWidth: 2, borderStyle: "dashed", borderColor: "#cfd8d3", borderRadius: 18, paddingVertical: 10, paddingHorizontal: 16 },
  soonText: { fontFamily: "Baloo2_500Medium", fontSize: 19, color: "#4d5c54" },
  footer: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 24, borderTopWidth: 2, borderTopColor: "#e6ebe8" },
  goBtn: { width: "100%", height: 72, alignItems: "center", justifyContent: "center", backgroundColor: GREEN, borderRadius: 18, borderBottomWidth: 7, borderBottomColor: ORANGE },
  goDisabled: { backgroundColor: "#8a968f", borderBottomColor: "#b9c1bd" },
  goText: { fontFamily: "Baloo2_700Bold", fontSize: 28, color: "#fff" },
  done: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", gap: 14, padding: 28 },
  doneImg: { height: 330, width: 134 },
  doneTitle: { fontFamily: "Baloo2_700Bold", fontSize: 34, lineHeight: 39, color: GREEN, textAlign: "center" },
  doneText: { fontFamily: "Baloo2_500Medium", fontSize: 24, color: INK, textAlign: "center" },
  backBtn: { paddingVertical: 8, paddingHorizontal: 28, backgroundColor: "#fff", borderWidth: 3, borderColor: "#cfd8d3", borderRadius: 18 },
  backText: { fontFamily: "Baloo2_700Bold", fontSize: 20, color: INK },
});
