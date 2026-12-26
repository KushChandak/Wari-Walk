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
      <ScrollView style={styles.main} contentContainerStyle={styles.content}>
        <Text style={styles.title}>{X("reg.title")}</Text>
        <Text style={styles.sub}>{X("reg.subtitle")}</Text>

        <Text style={styles.h2}>{X("reg.gender")}</Text>
        <View style={styles.genderRow}>
          {["female", "male"].map((g) => {
            const sel = gender === g;
            return (
              <Pressable key={g} testID={`gender-${g}`} accessibilityState={{ selected: sel }} onPress={() => setGender(g)} style={[styles.genderCard, sel && styles.genderSel]}>
                <View style={styles.avatarFrame}>
                  {g === "female" ? <Image source={WALKER} style={styles.avatarImg} resizeMode="contain" /> : <MaleAvatar width={96} height={236} />}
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
  content: { paddingTop: 26, paddingHorizontal: 20, paddingBottom: 16 },
  title: { fontFamily: "Baloo2_700Bold", fontSize: 30, lineHeight: 36, color: GREEN },
  sub: { fontFamily: "Baloo2_500Medium", fontSize: 19, color: "#4d5c54", marginTop: 2 },
  h2: { fontFamily: "Baloo2_700Bold", fontSize: 22, marginTop: 16, marginBottom: 8, color: INK },
  genderRow: { flexDirection: "row", gap: 12, justifyContent: "center" },
  genderCard: { flex: 1, alignItems: "center", padding: 10, borderRadius: 18, borderWidth: 3, borderColor: "#cfd8d3", backgroundColor: "#fff" },
  genderSel: { borderColor: GREEN, backgroundColor: "#eaf3ee" },
  avatarFrame: { width: 104, height: 104, borderRadius: 52, backgroundColor: "#eaf3ee", alignItems: "center", justifyContent: "flex-end", overflow: "hidden" },
  avatarImg: { width: 104, height: 104 },
  genderLabel: { fontFamily: "Baloo2_700Bold", fontSize: 20, color: INK, marginTop: 6 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: { flex: 1, height: 58, borderWidth: 3, borderColor: GREEN, borderRadius: 16, paddingHorizontal: 16, fontSize: 21, color: INK, backgroundColor: "#fff" },
  error: { color: "#A33A2B", fontSize: 15, marginTop: 6 },
  dropdown: { height: 62, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, backgroundColor: "#fff", borderWidth: 3, borderColor: GREEN, borderRadius: 18 },
  dropdownText: { fontFamily: "Baloo2_700Bold", fontSize: 22, color: INK, flexShrink: 1 },
  dropdownArrow: { fontFamily: "Baloo2_700Bold", fontSize: 18, color: GREEN, marginLeft: 10 },
  footer: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 24, borderTopWidth: 2, borderTopColor: "#e6ebe8" },
  goBtn: { minHeight: 68, alignItems: "center", justifyContent: "center", backgroundColor: GREEN, borderRadius: 18, borderBottomWidth: 7, borderBottomColor: ORANGE },
  goText: { fontFamily: "Baloo2_700Bold", fontSize: 25, color: "#fff" },
  modalRoot: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#0006" },
  sheet: { backgroundColor: "#fff", borderRadius: 22, borderWidth: 2, borderColor: GREEN, maxHeight: "78%", padding: 6 },
  option: { flexDirection: "row", alignItems: "center", paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16 },
  optionSelected: { backgroundColor: "#eaf3ee" },
  optionNative: { fontFamily: "Baloo2_700Bold", fontSize: 21, color: INK },
  optionEnglish: { fontFamily: "Baloo2_500Medium", fontSize: 13, color: "#4d5c54" },
  optionCheck: { fontFamily: "Baloo2_700Bold", fontSize: 24, color: GREEN, marginLeft: 10 },
});
