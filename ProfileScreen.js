// Profile: name + avatar, total steps, total distance, yatras completed, edit name/gender.
import React, { useState } from "react";
import { Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import { completedRuns, totals } from "./appState";
import { PILGRIMAGES } from "./pilgrimages";
import { localizeDigits } from "./i18n";
import { tExtra, tr } from "./i18n_extra";
import MaleAvatar from "./MaleAvatar";
import MicButton from "./MicButton";
import { BackBar } from "./YatraScreens";

const GREEN = "#1E5B43", INK = "#1F2A24", MUTED = "#5B6B62", LINE = "#D8E2DC";
const WALKER = require("./assets/wari/walker.png");

export default function ProfileScreen({ app, T, lang, onBack, onSaveProfile }) {
  const X = (k) => tExtra(lang, k);
  const p = app.profile;
  const t = totals(app);
  const runs = completedRuns(app);
  const [name, setName] = useState(p.name);
  const [gender, setGender] = useState(p.gender);
  const [saved, setSaved] = useState(false);

  function save() {
    if (!name.trim()) return;
    onSaveProfile({ name: name.trim(), gender });
    setSaved(true);
  }

  return (
    <View style={styles.screen} testID="screen-profile">
      <StatusBar barStyle="dark-content" />
      <BackBar title={X("profile.title")} onBack={onBack} T={T} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, styles.row]}>
          <View style={styles.avatarFrame}>
            {gender === "male" ? <MaleAvatar width={96} height={236} /> : <Image source={WALKER} style={styles.avatarImg} resizeMode="contain" />}
          </View>
          <View style={{ flex: 1 }}>
            <Text testID="profile-name" style={styles.big}>{p.name || X("home.you")}</Text>
            <Text style={styles.muted}>{X("profile.language")}: {require("./i18n").languageInfo(lang).native}</Text>
          </View>
        </View>

        <View style={styles.statRow}>
          <View style={styles.stat}><Text testID="profile-total-steps" style={styles.statNum}>{localizeDigits(lang, t.steps)}</Text><Text style={styles.statLbl}>{X("profile.totalSteps")}</Text></View>
          <View style={styles.stat}><Text testID="profile-total-km" style={styles.statNum}>{localizeDigits(lang, Math.round(t.km * 10) / 10)} {T("km")}</Text><Text style={styles.statLbl}>{X("profile.totalDistance")}</Text></View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("profile.completed")}: <Text testID="profile-completed-count">{localizeDigits(lang, runs.length)}</Text></Text>
          {runs.length === 0 ? (
            <Text testID="profile-completed-list" style={styles.muted}>{X("profile.noneCompleted")}</Text>
          ) : (
            <View testID="profile-completed-list">
              {runs.map((r) => {
                const y = PILGRIMAGES[r.yatraId];
                return (
                  <Text key={r.id} style={styles.listItem}>✓ {y ? tr(lang, T, y.titleKey) : r.yatraId} · {localizeDigits(lang, r.steps)} {X("common.steps")} · {localizeDigits(lang, Math.round(r.km))} {T("km")}</Text>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("profile.edit")}</Text>
          <View style={styles.row}>
            <TextInput testID="profile-name-input" style={styles.input} value={name} onChangeText={(v) => { setName(v); setSaved(false); }} maxLength={60} />
            <MicButton lang={lang} onResult={(text) => { setName(text); setSaved(false); }} compact />
          </View>
          <View style={styles.row}>
            {["female", "male"].map((g) => (
              <Pressable key={g} testID={`profile-gender-${g}`} onPress={() => { setGender(g); setSaved(false); }} style={[styles.segBtn, gender === g && styles.segSel]}>
                <Text style={[styles.segText, gender === g && { color: GREEN }]}>{X(g === "male" ? "reg.male" : "reg.female")}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable testID="profile-save" style={styles.primaryBtn} onPress={save}><Text style={styles.primaryText}>{saved ? X("profile.saved") : X("profile.save")}</Text></Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F8F5" },
  content: { padding: 14, gap: 12, paddingBottom: 40 },
  card: { backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatarFrame: { width: 96, height: 96, borderRadius: 48, backgroundColor: "#E8F1EC", alignItems: "center", justifyContent: "flex-end", overflow: "hidden" },
  avatarImg: { width: 96, height: 96 },
  big: { fontSize: 24, fontWeight: "bold", color: "#164534" },
  muted: { color: MUTED, fontSize: 15 },
  cardTitle: { fontSize: 19, fontWeight: "bold", color: "#164534" },
  statRow: { flexDirection: "row", gap: 10 },
  stat: { flex: 1, backgroundColor: "#fff", borderWidth: 1, borderColor: LINE, borderRadius: 16, padding: 12 },
  statNum: { fontSize: 22, fontWeight: "bold", color: "#164534" },
  statLbl: { fontSize: 13, color: MUTED },
  listItem: { fontSize: 16, color: INK, paddingVertical: 4 },
  input: { flex: 1, height: 52, borderWidth: 2, borderColor: LINE, borderRadius: 12, paddingHorizontal: 12, fontSize: 18, color: INK, backgroundColor: "#fff" },
  segBtn: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 2, borderColor: LINE, backgroundColor: "#fff" },
  segSel: { borderColor: GREEN, backgroundColor: "#E8F1EC" },
  segText: { fontSize: 17, fontWeight: "bold", color: INK },
  primaryBtn: { minHeight: 54, alignItems: "center", justifyContent: "center", backgroundColor: GREEN, borderRadius: 14 },
  primaryText: { color: "#fff", fontSize: 19, fontWeight: "bold" },
});
