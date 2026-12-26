// Settings: volumes, time of day, season, motion, text size, language, auto-read,
// name/gender and reset progress. Everything persists through the app store.
import React, { useState } from "react";
import { Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import { LANGUAGES, languageInfo } from "./i18n";
import { SEASONS, TEXT_SIZES } from "./appState";
import { getSeasonState } from "./mapEnv";
import { tExtra } from "./i18n_extra";
import MicButton from "./MicButton";
import { BackBar } from "./YatraScreens";

const GREEN = "#1E5B43", INK = "#1F2A24", MUTED = "#5B6B62", LINE = "#D8E2DC";

export default function SettingsScreen({ app, T, lang, onBack, onSetting, onLang, onSaveProfile, onReset }) {
  const X = (k) => tExtra(lang, k);
  const s = app.settings, p = app.profile;
  const [langOpen, setLangOpen] = useState(false);
  const [name, setName] = useState(p.name);
  const [gender, setGender] = useState(p.gender);
  const [saved, setSaved] = useState(false);
  const seasonNow = getSeasonState(new Date(), s, { hasSeasons: true });

  const stepper = (key, labelKey) => (
    <View style={styles.settingRow}>
      <Text style={styles.label}>{X(labelKey)}</Text>
      <View style={styles.stepper}>
        <Pressable testID={`${key}-minus`} style={styles.stepBtn} onPress={() => onSetting(key, Math.max(0, s[key] - 10))}><Text style={styles.stepText}>−</Text></Pressable>
        <Text testID={`${key}-value`} style={styles.stepVal}>{s[key]}%</Text>
        <Pressable testID={`${key}-plus`} style={styles.stepBtn} onPress={() => onSetting(key, Math.min(100, s[key] + 10))}><Text style={styles.stepText}>+</Text></Pressable>
      </View>
    </View>
  );
  const toggle = (key, labelKey, hintKey) => (
    <View style={styles.settingRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{X(labelKey)}</Text>
        {hintKey ? <Text style={styles.hint}>{X(hintKey)}</Text> : null}
      </View>
      <Pressable testID={`toggle-${key === "followTime" ? "follow-time" : key === "followSeason" ? "follow-season" : key === "reduceMotion" ? "reduce-motion" : key === "autoRead" ? "auto-read" : key}`} accessibilityRole="switch" accessibilityState={{ checked: !!s[key] }} onPress={() => onSetting(key, !s[key])} style={[styles.switch, s[key] && styles.switchOn]}>
        <View style={[styles.knob, s[key] && styles.knobOn]} />
      </Pressable>
    </View>
  );

  return (
    <View style={styles.screen} testID="screen-settings">
      <StatusBar barStyle="dark-content" />
      <BackBar title={X("settings.title")} onBack={onBack} T={T} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("settings.volume")}</Text>
          {stepper("masterVolume", "settings.masterVolume")}
          {stepper("voiceVolume", "settings.voiceVolume")}
          {stepper("sfxVolume", "settings.sfxVolume")}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("settings.time")}</Text>
          {toggle("followTime", "settings.followTime", "settings.followTimeHint")}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("settings.season")}</Text>
          {toggle("followSeason", "settings.followSeason", null)}
          <Text style={styles.label}>{X("settings.manualSeason")}</Text>
          <View style={styles.wrapRow}>
            {SEASONS.map((k) => (
              <Pressable key={k} testID={`season-${k}`} accessibilityRole="button" disabled={s.followSeason} onPress={() => onSetting("manualSeason", k)} style={[styles.chip, s.manualSeason === k && styles.chipSel, s.followSeason && { opacity: 0.5 }]}>
                <Text style={[styles.chipText, s.manualSeason === k && { color: GREEN }]}>{X("settings.season." + k)}</Text>
              </Pressable>
            ))}
          </View>
          <Text testID="season-current" style={styles.hint}>{X("settings.manualSeason")}: {X("settings.season." + seasonNow.season)}</Text>
          <Text style={styles.hint}>{X("settings.seasonWinterNote")}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("settings.motion")}</Text>
          {toggle("reduceMotion", "settings.reduceMotion", "settings.reduceMotionHint")}
          {toggle("wind", "settings.wind", null)}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("settings.textSize")}</Text>
          <View style={styles.wrapRow}>
            {Object.keys(TEXT_SIZES).map((k) => (
              <Pressable key={k} testID={`textsize-${k}`} onPress={() => onSetting("textSize", k)} style={[styles.chip, s.textSize === k && styles.chipSel]}>
                <Text style={[styles.chipText, s.textSize === k && { color: GREEN }]}>{X("settings.size." + k)}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("settings.language")}</Text>
          <Pressable testID="settings-lang-dropdown" style={styles.dropdown} onPress={() => setLangOpen(true)}>
            <Text style={styles.dropdownText}>{languageInfo(lang).native} ({languageInfo(lang).english})</Text>
            <Text style={{ color: GREEN, fontWeight: "bold" }}>▼</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("stories.title")}</Text>
          {toggle("autoRead", "settings.autoRead", "settings.autoReadHint")}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("settings.account")}</Text>
          <View style={styles.row}>
            <TextInput testID="settings-name-input" style={styles.input} value={name} onChangeText={(v) => { setName(v); setSaved(false); }} maxLength={60} />
            <MicButton lang={lang} onResult={(text) => { setName(text); setSaved(false); }} compact />
          </View>
          <View style={styles.row}>
            {["female", "male"].map((g) => (
              <Pressable key={g} testID={`settings-gender-${g}`} onPress={() => { setGender(g); setSaved(false); }} style={[styles.chip, { flex: 1, alignItems: "center" }, gender === g && styles.chipSel]}>
                <Text style={[styles.chipText, gender === g && { color: GREEN }]}>{X(g === "male" ? "reg.male" : "reg.female")}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable testID="settings-save-profile" style={styles.primaryBtn} onPress={() => { if (name.trim()) { onSaveProfile({ name: name.trim(), gender }); setSaved(true); } }}>
            <Text style={styles.primaryText}>{saved ? X("profile.saved") : X("profile.save")}</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("settings.reset")}</Text>
          <Text style={styles.hint}>{X("settings.resetHint")}</Text>
          <Pressable testID="reset-progress-btn" style={styles.dangerBtn} onPress={onReset}><Text style={styles.dangerText}>{X("settings.reset")}</Text></Pressable>
        </View>
      </ScrollView>

      <Modal visible={langOpen} transparent animationType="fade" onRequestClose={() => setLangOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setLangOpen(false)} />
          <View style={styles.sheet}>
            <ScrollView contentContainerStyle={{ paddingVertical: 4 }}>
              {LANGUAGES.map((l) => (
                <Pressable key={l.code} testID={`settings-lang-${l.code}`} style={[styles.option, l.code === lang && { backgroundColor: "#eaf3ee" }]} onPress={() => { setLangOpen(false); onLang(l.code); }}>
                  <View style={{ flex: 1 }}><Text style={styles.optionNative}>{l.native}</Text><Text style={styles.hint}>{l.english}</Text></View>
                  {l.code === lang && <Text style={{ color: GREEN, fontWeight: "bold", fontSize: 20 }}>✓</Text>}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F8F5" },
  content: { padding: 14, gap: 12, paddingBottom: 40 },
  card: { backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 14, gap: 10 },
  cardTitle: { fontSize: 19, fontWeight: "bold", color: "#164534" },
  settingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 4 },
  label: { fontSize: 17, fontWeight: "bold", color: INK, flexShrink: 1 },
  hint: { fontSize: 13, color: MUTED },
  stepper: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: GREEN, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  stepText: { fontSize: 22, fontWeight: "bold", color: GREEN },
  stepVal: { minWidth: 52, textAlign: "center", fontSize: 17, fontWeight: "bold", color: INK },
  switch: { width: 56, height: 32, borderRadius: 16, backgroundColor: "#E6EAE7", borderWidth: 2, borderColor: LINE, padding: 2, justifyContent: "center" },
  switchOn: { backgroundColor: GREEN, borderColor: GREEN },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: "#fff" },
  knobOn: { alignSelf: "flex-end" },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 46, paddingHorizontal: 14, justifyContent: "center", borderRadius: 12, borderWidth: 2, borderColor: LINE, backgroundColor: "#fff" },
  chipSel: { borderColor: GREEN, backgroundColor: "#E8F1EC" },
  chipText: { fontSize: 16, fontWeight: "bold", color: INK },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: { flex: 1, height: 52, borderWidth: 2, borderColor: LINE, borderRadius: 12, paddingHorizontal: 12, fontSize: 18, color: INK, backgroundColor: "#fff" },
  primaryBtn: { minHeight: 54, alignItems: "center", justifyContent: "center", backgroundColor: GREEN, borderRadius: 14 },
  primaryText: { color: "#fff", fontSize: 19, fontWeight: "bold" },
  dangerBtn: { minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 2, borderColor: "#A33A2B", backgroundColor: "#fff" },
  dangerText: { color: "#A33A2B", fontSize: 18, fontWeight: "bold" },
  dropdown: { height: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, borderWidth: 2, borderColor: LINE, borderRadius: 12, backgroundColor: "#fff" },
  dropdownText: { fontSize: 17, fontWeight: "bold", color: INK },
  modalRoot: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#0006" },
  sheet: { backgroundColor: "#fff", borderRadius: 22, borderWidth: 2, borderColor: GREEN, maxHeight: "78%", padding: 6 },
  option: { flexDirection: "row", alignItems: "center", paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16 },
  optionNative: { fontSize: 19, fontWeight: "bold", color: INK },
});
