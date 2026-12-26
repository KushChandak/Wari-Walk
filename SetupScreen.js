// First-launch setup screen: choose language and pilgrimage, then start the Wari.
// UI matches the wari-walk-setup.html mockup, with a language dropdown.
import { useEffect, useRef, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { useFonts } from "expo-font";
import { LANGUAGES, languageInfo, makeT } from "./i18n";
import { PILGRIMAGES, PILGRIMAGE_IDS } from "./pilgrimages";

const GREEN = "#1E5B43";
const ORANGE = "#E8751A";
const INK = "#14241C";
const WALKER = require("./assets/wari/setup-walker.png");

export default function SetupScreen({ lang, setLang, onFinish, initialPilgrimage }) {
  const [fontsLoaded, fontError] = useFonts({
    Baloo2_500Medium: require("./assets/fonts/Baloo2_500Medium.ttf"),
    Baloo2_700Bold: require("./assets/fonts/Baloo2_700Bold.ttf"),
    Baloo2_800ExtraBold: require("./assets/fonts/Baloo2_800ExtraBold.ttf"),
  });
  const [selected, setSelected] = useState(initialPilgrimage || null);
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (!fontsLoaded && !fontError) return <View style={styles.screen} />;

  const T = makeT(lang);

  function start() {
    if (!selected) return;
    setDone(true);
    clearTimeout(timer.current);
    // Show the confirmation, then enter the app
    timer.current = setTimeout(() => onFinish?.(selected), 3000);
  }

  function back() {
    clearTimeout(timer.current);
    setDone(false);
  }

  function pickLanguage(code) {
    setLang(code);
    setOpen(false);
  }

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <ScrollView style={styles.main} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>{T(selected ? PILGRIMAGES[selected].greetingKey : "setup.greeting")}</Text>
          <Image source={WALKER} style={styles.headerImg} resizeMode="contain" />
        </View>

        <Text style={styles.h2}>{T("setup.chooseLanguage")}</Text>
        <Pressable style={styles.dropdown} onPress={() => setOpen(true)}>
          <Text style={styles.dropdownText}>{languageInfo(lang).native}</Text>
          <Text style={styles.dropdownArrow}>▼</Text>
        </Pressable>

        <Text style={styles.h2}>{T("setup.choosePilgrimage")}</Text>
        <View style={{ gap: 12 }}>
          {PILGRIMAGE_IDS.map((id) => {
            const p = PILGRIMAGES[id];
            const isSelected = selected === id;
            return (
              <Pressable key={id} style={[styles.panBtn, isSelected && styles.selected]} onPress={() => setSelected(id)}>
                {isSelected && <View style={styles.selectedInner} pointerEvents="none" />}
                <Image source={p.setupImage} style={styles.panImg} resizeMode="contain" />
                <Text style={styles.panName}>{T(p.titleKey)}</Text>
                <Text style={styles.panSub}>{T(p.subtitleKey)}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.soon}><Text style={styles.soonText}>{T("setup.vaishnoDeviSoon")}</Text></View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={[styles.goBtn, !selected && styles.goDisabled]} disabled={!selected} onPress={start}>
          <Text style={styles.goText}>{selected ? T("setup.startWalking") : T("setup.choosePilgrimageFirst")}</Text>
        </Pressable>
      </View>

      {/* Language dropdown list */}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.sheet}>
            <ScrollView contentContainerStyle={{ paddingVertical: 4 }}>
              {LANGUAGES.map((l) => {
                const selected = l.code === lang;
                return (
                  <Pressable
                    key={l.code}
                    style={[styles.option, selected && styles.optionSelected]}
                    onPress={() => pickLanguage(l.code)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.optionNative}>{l.native}</Text>
                      <Text style={styles.optionEnglish}>{l.english}</Text>
                    </View>
                    {selected && <Text style={styles.optionCheck}>✓</Text>}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {done && (
        <View style={styles.done}>
          <Image source={WALKER} style={styles.doneImg} resizeMode="contain" />
          <Text style={styles.doneTitle}>{T(PILGRIMAGES[selected]?.letsGoKey || "setup.letsGo")}</Text>
          <Text style={styles.doneText}>{T(PILGRIMAGES[selected]?.startedKey || "setup.wariStarted")}</Text>
          <Pressable style={styles.backBtn} onPress={back}>
            <Text style={styles.backText}>{T("setup.back")}</Text>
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
  title: { fontFamily: "Baloo2_700Bold", fontSize: 30, lineHeight: 36, color: GREEN, flexShrink: 1 },
  headerImg: { height: 130, width: 53 },
  h2: { fontFamily: "Baloo2_700Bold", fontSize: 23, marginTop: 18, marginBottom: 8, color: INK },
  dropdown: { width: "100%", height: 68, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, backgroundColor: "#fff", borderWidth: 3, borderColor: GREEN, borderRadius: 18 },
  dropdownText: { fontFamily: "Baloo2_700Bold", fontSize: 26, color: INK, flexShrink: 1 },
  dropdownArrow: { fontFamily: "Baloo2_700Bold", fontSize: 20, color: GREEN, marginLeft: 10 },
  selected: { borderColor: GREEN, backgroundColor: "#eaf3ee" },
  selectedInner: { position: "absolute", top: 2, left: 2, right: 2, bottom: 2, borderWidth: 2, borderColor: GREEN, borderRadius: 13 },
  panBtn: { width: "100%", padding: 12, alignItems: "center", backgroundColor: "#fff", borderWidth: 3, borderColor: "#cfd8d3", borderRadius: 18 },
  panImg: { height: 150, width: 178 },
  panName: { fontFamily: "Baloo2_700Bold", fontSize: 27, color: INK, textAlign: "center" },
  panSub: { fontFamily: "Baloo2_500Medium", fontSize: 19, color: INK, textAlign: "center" },
  soon: { marginTop: 10, borderWidth: 2, borderStyle: "dashed", borderColor: "#cfd8d3", borderRadius: 18, paddingVertical: 10, paddingHorizontal: 16 },
  soonText: { fontFamily: "Baloo2_500Medium", fontSize: 19, color: "#4d5c54" },
  footer: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 24, borderTopWidth: 2, borderTopColor: "#e6ebe8" },
  goBtn: { width: "100%", minHeight: 72, paddingVertical: 10, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: GREEN, borderRadius: 18, borderBottomWidth: 7, borderBottomColor: ORANGE },
  goDisabled: { backgroundColor: "#8a968f", borderBottomColor: "#b9c1bd" },
  goText: { fontFamily: "Baloo2_700Bold", fontSize: 25, lineHeight: 31, color: "#fff", textAlign: "center" },
  modalRoot: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#0006" },
  sheet: { backgroundColor: "#fff", borderRadius: 22, borderWidth: 2, borderColor: GREEN, maxHeight: "78%", padding: 6 },
  option: { flexDirection: "row", alignItems: "center", paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16 },
  optionSelected: { backgroundColor: "#eaf3ee" },
  optionNative: { fontFamily: "Baloo2_700Bold", fontSize: 21, color: INK },
  optionEnglish: { fontFamily: "Baloo2_500Medium", fontSize: 13, color: "#4d5c54" },
  optionCheck: { fontFamily: "Baloo2_700Bold", fontSize: 24, color: GREEN, marginLeft: 10 },
  done: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", gap: 14, padding: 28 },
  doneImg: { height: 330, width: 134 },
  doneTitle: { fontFamily: "Baloo2_700Bold", fontSize: 34, lineHeight: 39, color: GREEN, textAlign: "center" },
  doneText: { fontFamily: "Baloo2_500Medium", fontSize: 24, color: INK, textAlign: "center" },
  backBtn: { paddingVertical: 8, paddingHorizontal: 28, backgroundColor: "#fff", borderWidth: 3, borderColor: "#cfd8d3", borderRadius: 18 },
  backText: { fontFamily: "Baloo2_700Bold", fontSize: 20, color: INK },
});
