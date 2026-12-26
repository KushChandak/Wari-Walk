// Yatra list and yatra details screens, with the shared Back bar.
import React from "react";
import { Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { PILGRIMAGES, PILGRIMAGE_IDS } from "./pilgrimages";
import { completedRuns, isLocked, lastRun } from "./appState";
import { stopName, tExtra, tr } from "./i18n_extra";
import { localizeDigits } from "./i18n";

const GREEN = "#1E5B43", SAFFRON = "#FFB347", INK = "#1F2A24", MUTED = "#5B6B62", LINE = "#D8E2DC";

export function BackBar({ title, onBack, T, right }) {
  return (
    <View style={styles.topbar}>
      <Pressable testID="back-btn" onPress={onBack} style={styles.backBtn} accessibilityRole="button">
        <Text style={styles.backText}>← {T("setup.back")}</Text>
      </Pressable>
      {title ? <Text style={styles.topTitle} numberOfLines={1}>{title}</Text> : <View style={{ flex: 1 }} />}
      {right || null}
    </View>
  );
}

export function YouBox({ app, T, onPress }) {
  const p = app.profile;
  return (
    <Pressable testID="you-box" onPress={onPress} style={styles.youBox}>
      {p.gender === "male" ? <Image source={require("./assets/wari/walker.png")} style={[styles.youAvatar, { opacity: 0 }]} /> : <Image source={require("./assets/wari/walker.png")} style={styles.youAvatar} resizeMode="contain" />}
      <Text style={styles.youText} numberOfLines={1}>{p.name || tExtra(p.lang, "home.you")}</Text>
    </Pressable>
  );
}

export function YatraListScreen({ app, T, lang, onBack, onOpen }) {
  const X = (k) => tExtra(lang, k);
  return (
    <View style={styles.screen} testID="screen-yatras">
      <StatusBar barStyle="dark-content" />
      <BackBar title={X("yatras.title")} onBack={onBack} T={T} />
      <ScrollView contentContainerStyle={styles.content}>
        {PILGRIMAGE_IDS.map((id) => {
          const p = PILGRIMAGES[id];
          const active = app.active && app.active.yatraId === id;
          const locked = isLocked(app, id);
          const completed = completedRuns(app).some((r) => r.yatraId === id);
          const last = lastRun(app, id);
          return (
            <Pressable key={id} testID={`yatra-card-${id}`} onPress={() => onOpen(id)} style={[styles.card, locked && { opacity: 0.75, backgroundColor: "#F1F3F1" }]}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{tr(lang, T, p.titleKey)}</Text>
                {active ? <Text testID={`status-${id}`} style={[styles.badge, { backgroundColor: "#E8F1EC", color: GREEN }]}>{X("yatras.inProgress")}</Text>
                  : locked ? <Text testID={`lock-${id}`} style={[styles.badge, { backgroundColor: "#F3E9E6", color: "#A33A2B" }]}>🔒 {X("yatras.locked")}</Text>
                  : completed ? <Text testID={`status-${id}`} style={[styles.badge, { backgroundColor: "#E8F1EC", color: GREEN }]}>{X("yatras.completed")}</Text>
                  : <Text testID={`status-${id}`} style={[styles.badge, { backgroundColor: "#ECEFEC", color: MUTED }]}>{X("yatras.available")}</Text>}
              </View>
              <Text style={styles.muted}>{tr(lang, T, p.subtitleKey)}</Text>
              {locked ? <Text testID={`lock-text-${id}`} style={styles.lockText}>🔒 {X("yatras.lockedText")}</Text> : null}
              {last && last.status === "ended-early" && !active ? <Text style={styles.muted}>{X("yatras.endedEarly")}</Text> : null}
              <View style={styles.rowBetween}>
                <Text style={styles.muted}>{localizeDigits(lang, Math.round(p.endKm))} {T("km")} · {localizeDigits(lang, p.stops.length)} {X("yatras.stops")}</Text>
                <Text style={[styles.badge, { backgroundColor: "#E8F1EC", color: GREEN }]}>{X("yatras.details")} ›</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function YatraDetailsScreen({ app, T, lang, yatraId, onBack, onStart, onContinue, onStories }) {
  const X = (k) => tExtra(lang, k);
  const p = PILGRIMAGES[yatraId] || PILGRIMAGES.pandharpur;
  const active = app.active && app.active.yatraId === p.id;
  const locked = isLocked(app, p.id);
  return (
    <View style={styles.screen} testID="screen-yatra-details">
      <StatusBar barStyle="dark-content" />
      <BackBar title={tr(lang, T, p.titleKey)} onBack={onBack} T={T} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.muted}>{tr(lang, T, p.subtitleKey)}</Text>
          <Text style={styles.about}>{tr(lang, T, p.aboutKey)}</Text>
          <View style={styles.statRow}>
            <View style={styles.stat}><Text style={styles.statNum}>{localizeDigits(lang, Math.round(p.realTotalKm))} {T("km")}</Text><Text style={styles.statLbl}>{X("yatras.realDistance")}</Text></View>
            <View style={styles.stat}><Text style={styles.statNum}>{localizeDigits(lang, p.endKm)} {T("km")}</Text><Text style={styles.statLbl}>{X("yatras.appDistance")}</Text></View>
          </View>
        </View>
        {p.hasSeasons ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{X("yatras.seasonNote")}</Text>
            <Text style={styles.muted}>{X("settings.seasonWinterNote")}</Text>
            <Text style={styles.about}>{X("yatras.winterNote")}</Text>
          </View>
        ) : null}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{X("yatras.route")}</Text>
          {p.stops.map((s, i) => (
            <View key={s.key} style={styles.routeRow}>
              <Text style={styles.routeKm}>{localizeDigits(lang, s.km)}</Text>
              <Text style={styles.routeName}>{stopName(s, lang)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.card}>
          {active ? (
            <Pressable testID="continue-yatra-btn" style={styles.primaryBtn} onPress={onContinue}><Text style={styles.primaryText}>{X("yatras.continue")}</Text></Pressable>
          ) : locked ? (
            <>
              <Text testID="details-locked" style={styles.lockText}>🔒 {X("yatras.lockedText")}</Text>
              <Pressable testID="start-yatra-btn" accessibilityRole="button" disabled accessibilityState={{ disabled: true }} style={[styles.primaryBtn, { opacity: 0.45 }]}><Text style={styles.primaryText}>{X("yatras.start")}</Text></Pressable>
            </>
          ) : (
            <Pressable testID="start-yatra-btn" style={styles.primaryBtn} onPress={() => onStart(p.id)}><Text style={styles.primaryText}>{X("yatras.start")}</Text></Pressable>
          )}
          <Pressable testID="details-stories-btn" style={styles.secondaryBtn} onPress={() => onStories(p.id)}><Text style={styles.secondaryText}>{X("yatras.storiesBtn")}</Text></Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F8F5" },
  topbar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingTop: (StatusBar.currentHeight || 24) + 8, paddingBottom: 10, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: LINE },
  backBtn: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 22, borderWidth: 2, borderColor: GREEN, backgroundColor: "#fff", justifyContent: "center" },
  backText: { color: GREEN, fontWeight: "bold", fontSize: 16 },
  topTitle: { flex: 1, fontSize: 19, fontWeight: "bold", color: "#164534", textAlign: "center", marginRight: 8 },
  content: { padding: 14, gap: 12, paddingBottom: 40 },
  card: { backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 14, gap: 8 },
  cardTitle: { fontSize: 19, fontWeight: "bold", color: "#164534", flexShrink: 1 },
  muted: { color: MUTED, fontSize: 15 },
  about: { color: INK, fontSize: 17, lineHeight: 25 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, fontSize: 13, fontWeight: "bold", overflow: "hidden" },
  lockText: { color: "#A33A2B", fontSize: 15, fontWeight: "bold" },
  statRow: { flexDirection: "row", gap: 10 },
  stat: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 14, padding: 10 },
  statNum: { fontSize: 20, fontWeight: "bold", color: "#164534" },
  statLbl: { fontSize: 13, color: MUTED },
  routeRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: "#EEF2EF" },
  routeKm: { width: 54, fontSize: 14, fontWeight: "bold", color: GREEN },
  routeName: { flex: 1, fontSize: 17, color: INK },
  primaryBtn: { minHeight: 58, alignItems: "center", justifyContent: "center", backgroundColor: GREEN, borderRadius: 16, paddingHorizontal: 16 },
  primaryText: { color: "#fff", fontSize: 20, fontWeight: "bold" },
  secondaryBtn: { minHeight: 50, alignItems: "center", justifyContent: "center", backgroundColor: "#fff", borderRadius: 16, borderWidth: 2, borderColor: GREEN, paddingHorizontal: 16 },
  secondaryText: { color: GREEN, fontSize: 18, fontWeight: "bold" },
  youBox: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 2, borderColor: LINE, borderRadius: 999, paddingLeft: 4, paddingRight: 10, paddingVertical: 3, backgroundColor: "#fff", maxWidth: 130 },
  youAvatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: "#E8F1EC" },
  youText: { fontWeight: "bold", color: "#164534", fontSize: 14, flexShrink: 1 },
});
