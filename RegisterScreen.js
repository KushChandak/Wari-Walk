// First-launch registration: name, gender (with avatars) and language.
// Changing the language re-renders this page instantly in the new language.
import React, { useState } from "react";
import { Image, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import { useFonts } from "expo-font";
import { LANGUAGES, languageInfo, makeT } from "./i18n";
import { tExtra } from "./i18n_extra";
import MaleAvatar from "./MaleAvatar";
import MicButton from "./MicButton";

const GREEN = "#1E5B43", ORANGE = "#E8751A", INK = "#14241C";
const WALKER = require("./assets/wari/walker.png");
const TEMPLE = require("./assets/wari/setup-temple.png");
const BANYAN = require("./assets/wari/tree_banyan.png");
const NEEM = require("./assets/wari/tree_neem.png");

export default function RegisterScreen({ lang, setLang, onDone }) {
  const [fontsLoaded, fontError] = useFonts({
    Baloo2_500Medium: require("./assets/fonts/Baloo2_500Medium.ttf"),
    Baloo2_700Bold: require("./assets/fonts/Baloo2_700Bold.ttf"),
    Baloo2_800ExtraBold: require("./assets/fonts/Baloo2_800ExtraBold.ttf"),
  });
  const [name, setName] = useState("");
  const [gender, setGender] = useState("female");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  if (!fontsLoaded && !fontError) return <View style={styles.screen} />;
  const T = makeT(lang);
  const X = (k) => tExtra(lang, k);

  function submit() {
    const n = name.trim();
    if (!n) { setError(X("reg.nameRequired")); return; }
    onDone({ name: n, gender, lang });
  }

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <ScrollView style={styles.main} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.heroArt}>
            <Image source={BANYAN} style={styles.treeLeft} resizeMode="contain" />
            <View style={styles.templeWrap}>
              <View style={styles.sun} />
              <Image source={TEMPLE} style={styles.temple} resizeMode="contain" />
            </View>
            <Image source={NEEM} style={styles.treeRight} resizeMode="contain" />
          </View>
          <Text style={styles.title}>{X("reg.title")}</Text>
          <View style={styles.accent} />
          <Text style={styles.sub}>{X("reg.subtitle")}</Text>
        </View>

        <View style={styles.form}>
          <Text style={[styles.h2, styles.h2First]}>{X("reg.gender")}</Text>
          <View style={styles.genderRow}>
            {["female", "male"].map((g) => {
              const sel = gender === g;
              return (
                <Pressable key={g} testID={`gender-${g}`} accessibilityState={{ selected: sel }} onPress={() => setGender(g)} style={[styles.genderCard, sel && styles.genderSel]}>
                  {sel ? <View style={styles.check}><Text style={styles.checkText}>✓</Text></View> : null}
                  <View style={styles.avatarFrame}>
                    {g === "female" ? <Image source={WALKER} style={styles.avatarImg} resizeMode="contain" /> : <MaleAvatar width={90} height={221} />}
                  </View>
                  <Text style={styles.genderLabel}>{X(g === "male" ? "reg.male" : "reg.female")}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.h2}>{X("reg.name")}</Text>
          <View style={styles.nameRow}>
            <TextInput testID="name-input" style={styles.input} value={name} onChangeText={(v) => { setName(v); setError(""); }} placeholder={X("reg.namePlaceholder")} placeholderTextColor="#7a8a80" maxLength={60} />
            <MicButton lang={lang} onResult={(text) => { setName(text); setError(""); }} compact />
          </View>
          {error ? <Text testID="reg-error" style={styles.error}>{error}</Text> : null}

          <Text style={styles.h2}>{X("reg.language")}</Text>
          <Pressable testID="lang-dropdown" style={styles.dropdown} onPress={() => setOpen(true)}>
            <Text style={styles.dropdownText}>{languageInfo(lang).native} ({languageInfo(lang).english})</Text>
            <Text style={styles.dropdownArrow}>▼</Text>
          </Pressable>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable testID="register-continue" style={styles.goBtn} onPress={submit}>
          <Text style={styles.goText}>{X("reg.continue")}</Text>
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.sheet}>
            <ScrollView contentContainerStyle={{ paddingVertical: 4 }}>
              {LANGUAGES.map((l) => {
                const selected = l.code === lang;
                return (
                  <Pressable key={l.code} testID={`lang-option-${l.code}`} style={[styles.option, selected && styles.optionSelected]} onPress={() => { setLang(l.code); setOpen(false); }}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff" },
  main: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: 12 },
  // Welcome banner: temple crest with trees, bold title, saffron accent
  hero: {
    alignItems: "center",
    backgroundColor: "#FFF4E5",
    paddingTop: (StatusBar.currentHeight || 0) + 14,
    paddingBottom: 18,
    paddingHorizontal: 18,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    overflow: "hidden",
  },
  heroArt: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", height: 106, marginBottom: 2 },
  templeWrap: { width: 128, height: 106, alignItems: "center", justifyContent: "flex-end" },
  sun: { position: "absolute", top: 2, width: 92, height: 92, borderRadius: 46, backgroundColor: "#FFD9A8" },
  temple: { width: 126, height: 106 },
  treeLeft: { width: 62, height: 54, marginRight: 2, marginBottom: 4 },
  treeRight: { width: 48, height: 58, marginLeft: 2, marginBottom: 4 },
  title: { fontFamily: "Baloo2_800ExtraBold", fontSize: 31, lineHeight: 37, color: GREEN, textAlign: "center", marginTop: 4, paddingHorizontal: 4 },
  accent: { width: 48, height: 5, borderRadius: 3, backgroundColor: ORANGE, marginTop: 6, marginBottom: 6 },
  sub: { fontFamily: "Baloo2_500Medium", fontSize: 16, lineHeight: 21, color: "#4d5c54", textAlign: "center", paddingHorizontal: 8 },
  // Form sits in the middle of the space left between the banner and the button
  form: { flex: 1, justifyContent: "center", paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10 },
  h2: { fontFamily: "Baloo2_700Bold", fontSize: 20, marginTop: 12, marginBottom: 6, color: INK },
  h2First: { marginTop: 0 },
  genderRow: { flexDirection: "row", gap: 12, justifyContent: "center" },
  genderCard: { flex: 1, alignItems: "center", paddingTop: 10, paddingBottom: 8, paddingHorizontal: 8, borderRadius: 20, borderWidth: 3, borderColor: "#cfd8d3", backgroundColor: "#fff" },
  genderSel: { borderColor: GREEN, backgroundColor: "#eaf3ee" },
  check: { position: "absolute", top: 8, right: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: GREEN, alignItems: "center", justifyContent: "center", zIndex: 1 },
  checkText: { color: "#fff", fontFamily: "Baloo2_700Bold", fontSize: 16, lineHeight: 20 },
  avatarFrame: { width: 94, height: 94, borderRadius: 47, backgroundColor: "#eaf3ee", alignItems: "center", justifyContent: "flex-end", overflow: "hidden" },
  avatarImg: { width: 94, height: 94 },
  genderLabel: { fontFamily: "Baloo2_700Bold", fontSize: 19, color: INK, marginTop: 6 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: { flex: 1, height: 56, borderWidth: 3, borderColor: GREEN, borderRadius: 16, paddingHorizontal: 16, fontSize: 20, color: INK, backgroundColor: "#fff" },
  error: { color: "#A33A2B", fontSize: 15, marginTop: 6 },
  dropdown: { height: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, backgroundColor: "#fff", borderWidth: 3, borderColor: GREEN, borderRadius: 18 },
  dropdownText: { fontFamily: "Baloo2_700Bold", fontSize: 21, color: INK, flexShrink: 1 },
  dropdownArrow: { fontFamily: "Baloo2_700Bold", fontSize: 18, color: GREEN, marginLeft: 10 },
  footer: { paddingTop: 10, paddingHorizontal: 20, paddingBottom: 20, borderTopWidth: 2, borderTopColor: "#e6ebe8", backgroundColor: "#fff" },
  goBtn: { minHeight: 66, alignItems: "center", justifyContent: "center", backgroundColor: GREEN, borderRadius: 18, borderBottomWidth: 7, borderBottomColor: ORANGE },
  goText: { fontFamily: "Baloo2_700Bold", fontSize: 25, color: "#fff" },
  modalRoot: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#0006" },
  sheet: { backgroundColor: "#fff", borderRadius: 22, borderWidth: 2, borderColor: GREEN, maxHeight: "78%", padding: 6 },
  option: { flexDirection: "row", alignItems: "center", paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16 },
  optionSelected: { backgroundColor: "#eaf3ee" },
  optionNative: { fontFamily: "Baloo2_700Bold", fontSize: 21, color: INK },
  optionEnglish: { fontFamily: "Baloo2_500Medium", fontSize: 13, color: "#4d5c54" },
  optionCheck: { fontFamily: "Baloo2_700Bold", fontSize: 24, color: GREEN, marginLeft: 10 },
});
