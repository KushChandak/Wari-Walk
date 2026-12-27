// Read-only profile: name + avatar, total steps, total distance, yatras completed.
// Opened from the "You" box (or another member) in the Dindi tab.
import React from "react";
import { Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { completedRuns, totals } from "./appState";
import { PILGRIMAGES } from "./pilgrimages";
import { localizeDigits } from "./i18n";
import { tExtra, tr } from "./i18n_extra";
import MaleAvatar from "./MaleAvatar";
import { BackBar } from "./YatraScreens";

const GREEN = "#1E5B43", INK = "#1F2A24", MUTED = "#5B6B62", LINE = "#D8E2DC";
const WALKER = require("./assets/wari/walker.png");

export default function ProfileScreen({ app, T, lang, member, todaySteps = 0, todayKm = 0, onBack, onOpenSettings }) {
  const X = (k) => tExtra(lang, k);
  const p = app.profile;
  const isMember = !!member;
  const t = totals(app);
  const runs = completedRuns(app);
  const name = isMember ? member.name : p.name;
  const gender = isMember ? "female" : p.gender;

  return (
    <View style={styles.screen} testID="screen-profile">
      <StatusBar barStyle="dark-content" />
      <BackBar title={isMember ? name : X("profile.title")} onBack={onBack} T={T} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, styles.row]}>
          <View style={styles.avatarFrame}>
            {gender === "male" ? <MaleAvatar width={96} height={236} /> : <Image source={WALKER} style={styles.avatarImg} resizeMode="contain" />}
          </View>
          <View style={{ flex: 1 }}>
            <Text testID="profile-name" style={styles.big}>{name || X("home.you")}</Text>
            {isMember ? (
              <Text style={styles.muted}>{X("dindi.inYourDindi")} · {localizeDigits(lang, Math.floor(Number(member.km) || 0))} {T("km")}</Text>
            ) : (
              <Text style={styles.muted}>{X("profile.language")}: {require("./i18n").languageInfo(lang).native}</Text>
            )}
          </View>
        </View>

        {isMember ? null : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{X("profile.today")}</Text>
              <View style={styles.statRow}>
                <View style={styles.stat}><Text testID="profile-today-steps" style={styles.statNum}>{localizeDigits(lang, todaySteps)}</Text><Text style={styles.statLbl}>{X("profile.stepsToday")}</Text></View>
                <View style={styles.stat}><Text testID="profile-today-km" style={styles.statNum}>{localizeDigits(lang, Math.round(todayKm * 10) / 10)} {T("km")}</Text><Text style={styles.statLbl}>{X("profile.distanceToday")}</Text></View>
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

            {onOpenSettings ? (
              <Pressable testID="open-settings" style={styles.secondaryBtn} onPress={onOpenSettings}>
                <Text style={styles.secondaryText}>⚙ {X("settings.title")}</Text>
              </Pressable>
            ) : null}
          </>
        )}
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
  secondaryBtn: { minHeight: 52, alignItems: "center", justifyContent: "center", backgroundColor: "#fff", borderRadius: 14, borderWidth: 2, borderColor: GREEN },
  secondaryText: { color: GREEN, fontSize: 18, fontWeight: "bold" },
});
