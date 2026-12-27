// The Dindi tab: the shared group of family and friends.
// Members and voice cheers come from the Dindi server (see dindi.js and ../wari-walk-server).
import { useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Share, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import {
  createInvite,
  getCheers,
  joinDindi,
  loadIdentity,
  lookupInvite,
  markCheerHeard,
  saveIdentity,
  sendCheer,
  syncDindi,
} from "./dindi";
import { localizeDigits, makeT } from "./i18n";

const GREEN = "#1E5B43", SAFFRON = "#FFB347", INK = "#1F2A24";
const COLORS = [SAFFRON, "#9CCBE0", "#F4A6A6", "#B8D8A0", "#D6B4E8", "#F2C879"];
const MAX_RECORD_MS = 15000;

function mimeForUri(uri) {
  const u = (uri || "").toLowerCase();
  if (u.endsWith(".webm")) return "audio/webm";
  if (u.endsWith(".3gp")) return "audio/3gpp";
  if (u.endsWith(".wav")) return "audio/wav";
  if (u.endsWith(".mp3")) return "audio/mpeg";
  return Platform.OS === "web" ? "audio/webm" : "audio/mp4";
}

export default function DindiScreen({ lang, km, endKm, joinCode, onJoinHandled, completed, profileName, onOpenProfile, onOpenMember }) {
  const T = makeT(lang);
  const N = (n) => localizeDigits(lang, n);
  const formatTime = (ms) => {
    const s = Math.max(0, Math.round((ms || 0) / 1000));
    return N(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
  };

  const [identity, setIdentity] = useState(null); // { deviceId, name }
  const [members, setMembers] = useState([]); // from the server
  const [cheers, setCheers] = useState({ received: [], sent: [] });
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [namePrompt, setNamePrompt] = useState(false); // ask name before adding people
  const [joinInfo, setJoinInfo] = useState(null); // { code, referrerName }
  const [nameInput, setNameInput] = useState("");
  const [notice, setNotice] = useState(null);

  // Voice cheer playback
  const player = useAudioPlayer(null);
  const audioStatus = useAudioPlayerStatus(player);
  const [playingCheer, setPlayingCheer] = useState(null); // cheer id, or "preview"

  // Voice cheer recording
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);
  const [recordingFor, setRecordingFor] = useState(null); // member being replied to
  const [recState, setRecState] = useState("idle"); // idle | recording | recorded | sending
  const [recordedUri, setRecordedUri] = useState(null);
  const [recordedMime, setRecordedMime] = useState("audio/mp4");
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [recError, setRecError] = useState(null);
  const stopping = useRef(false);

  const alive = useRef(true);
  const kmRef = useRef(km);
  kmRef.current = km;
  const lastSyncedKm = useRef(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (recorder.getStatus().isRecording) recorder.stop().catch(() => {});
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    };
  }, []);

  // Notices disappear after a few seconds
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Load this phone's identity; if a name is saved, pull the dindi from the server
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const id = await loadIdentity();
      if (cancelled || !alive.current) return;
      setIdentity(id);
      if (id.name) {
        await refresh(id, id.name);
        loadCheers(id);
      } else {
        setStatus("ready");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Send our latest km when it changes while this tab is open
  useEffect(() => {
    if (!identity || !identity.name) return;
    if (Math.floor(km) === lastSyncedKm.current) return;
    const timer = setTimeout(() => refresh(identity, identity.name), 700);
    return () => clearTimeout(timer);
  }, [km, identity]);

  // Check for new cheers every 15 seconds while this tab is open
  useEffect(() => {
    if (!identity || !identity.name) return;
    const timer = setInterval(() => loadCheers(identity), 15000);
    return () => clearInterval(timer);
  }, [identity]);

  // Someone opened an invite link: look up who invited us, then ask for a name
  useEffect(() => {
    if (!joinCode || !identity) return;
    let cancelled = false;
    (async () => {
      setBusy(true);
      try {
        const info = await lookupInvite(joinCode);
        if (cancelled || !alive.current) return;
        setJoinInfo({ code: joinCode, referrerName: info.referrerName });
        setNameInput(identity.name || "");
        setError(null);
      } catch (e) {
        if (cancelled || !alive.current) return;
        if (e.code === "not_found" || e.status === 404) {
          setNotice(T("dindi.invalidLink"));
        } else {
          setError(e.message);
        }
      } finally {
        if (alive.current) setBusy(false);
        onJoinHandled?.();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [joinCode, identity]);

  // A cheer finished playing: mark it heard
  useEffect(() => {
    if (!audioStatus?.didJustFinish) return;
    if (!playingCheer || playingCheer === "preview") return;
    const cheer = cheers.received.find((c) => c.id === playingCheer);
    setPlayingCheer(null);
    if (!cheer || cheer.heard || !identity) return;
    setCheers((old) => ({
      ...old,
      received: old.received.map((c) => (c.id === cheer.id ? { ...c, heard: true } : c)),
    }));
    markCheerHeard(cheer.id, identity.deviceId).catch(() => {});
  }, [audioStatus?.didJustFinish]);

  // Stop recording automatically at 15 seconds
  useEffect(() => {
    if (recState === "recording" && recorderState.durationMillis >= MAX_RECORD_MS) {
      stopRecording();
    }
  }, [recState, recorderState.durationMillis]);

  async function refresh(id, name) {
    lastSyncedKm.current = Math.floor(kmRef.current);
    try {
      const data = await syncDindi({ deviceId: id.deviceId, name, km: Math.floor(kmRef.current) });
      if (!alive.current) return;
      setMembers(data.members || []);
      setStatus("ready");
      setError(null);
      loadCheers(id);
    } catch (e) {
      if (!alive.current) return;
      setStatus("error");
      setError(e.message);
    }
  }

  async function loadCheers(id) {
    if (!id || !id.name) return;
    try {
      const data = await getCheers(id.deviceId);
      if (!alive.current) return;
      setCheers({ received: data.received || [], sent: data.sent || [] });
    } catch (e) {
      // cheers are extra; the member list still works without them
    }
  }

  function startAddPeople() {
    if (!identity || busy) return;
    if (!identity.name) {
      setNameInput("");
      setNamePrompt(true);
      return;
    }
    doInvite(identity, identity.name);
  }

  async function doInvite(id, name) {
    setBusy(true);
    setError(null);
    try {
      const data = await createInvite({ deviceId: id.deviceId, name, km: Math.floor(kmRef.current) });
      if (!alive.current) return;
      setMembers(data.members || []);
      setStatus("ready");
      lastSyncedKm.current = Math.floor(kmRef.current);
      const message = T("dindi.inviteMessage", { link: data.link });
      try {
        await Share.share({ message, title: T("dindi.inviteTitle") });
      } catch (shareError) {
        // Sharing not available (for example on web): show the link instead
        setNotice(data.link);
      }
    } catch (e) {
      if (!alive.current) return;
      setError(e.message);
      if (e.message === "not_configured") setStatus("error");
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  async function saveNameAndInvite() {
    const name = nameInput.trim();
    if (!name || !identity || busy) return;
    const next = { ...identity, name };
    setIdentity(next);
    saveIdentity(next).catch(() => {});
    setNamePrompt(false);
    await doInvite(next, name);
  }

  async function confirmJoin() {
    const name = nameInput.trim();
    if (!name || !joinInfo || !identity || busy) return;
    setBusy(true);
    setError(null);
    try {
      const data = await joinDindi({
        code: joinInfo.code,
        deviceId: identity.deviceId,
        name,
        km: Math.floor(kmRef.current),
      });
      if (!alive.current) return;
      const next = { ...identity, name };
      setIdentity(next);
      saveIdentity(next).catch(() => {});
      setMembers(data.members || []);
      setStatus("ready");
      lastSyncedKm.current = Math.floor(kmRef.current);
      setJoinInfo(null);
      loadCheers(next);
      if (data.already) {
        setNotice(T("dindi.ownLink"));
      } else {
        setNotice(T("dindi.nowInSameDindi", { name: data.referrer.name }));
      }
    } catch (e) {
      if (!alive.current) return;
      if (e.code === "not_found" || e.status === 404) {
        setJoinInfo(null);
        setNotice(T("dindi.invalidLink"));
      } else {
        setError(e.message);
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  function closeModal() {
    if (busy) return;
    setNamePrompt(false);
    setJoinInfo(null);
  }

  // --- voice cheers ---

  function latestFrom(memberId) {
    return cheers.received.find((c) => c.fromId === memberId) || null;
  }

  function latestTo(memberId) {
    return cheers.sent.find((c) => c.toId === memberId) || null;
  }

  function playCheer(cheer) {
    if (!cheer) return;
    if (playingCheer === cheer.id) {
      if (audioStatus?.playing) {
        player.pause();
        return;
      }
      if (audioStatus?.didJustFinish || (audioStatus?.duration > 0 && audioStatus.currentTime >= audioStatus.duration - 0.2)) {
        player.seekTo(0);
      }
      player.play();
      return;
    }
    player.replace({ uri: cheer.url });
    player.play();
    setPlayingCheer(cheer.id);
  }

  function openRecorder(member) {
    if (recState === "sending") return;
    player.pause();
    setPlayingCheer(null);
    setRecordingFor(member);
    setRecState("idle");
    setRecordedUri(null);
    setRecordedDuration(0);
    setRecError(null);
  }

  async function startRecording() {
    setRecError(null);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setRecError(T("dindi.micPermission"));
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecState("recording");
    } catch (e) {
      setRecError(T("dindi.recordStartFailed"));
      setRecState("idle");
    }
  }

  async function stopRecording() {
    if (recState !== "recording" || stopping.current) return;
    stopping.current = true;
    try {
      const duration = recorderState.durationMillis;
      await recorder.stop();
      const uri = recorder.uri || recorderState.url;
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      if (!uri) {
        setRecError(T("dindi.recordNotSaved"));
        setRecState("idle");
        return;
      }
      setRecordedUri(uri);
      setRecordedMime(mimeForUri(uri));
      setRecordedDuration(duration);
      setRecState("recorded");
    } catch (e) {
      setRecError(T("dindi.recordStopFailed"));
      setRecState("idle");
    } finally {
      stopping.current = false;
    }
  }

  function previewRecording() {
    if (!recordedUri) return;
    player.replace({ uri: recordedUri });
    player.play();
    setPlayingCheer("preview");
  }

  async function sendRecording() {
    if (!recordedUri || !recordingFor || !identity || recState === "sending") return;
    setRecState("sending");
    setRecError(null);
    try {
      await sendCheer({
        fromId: identity.deviceId,
        toId: recordingFor.id,
        uri: recordedUri,
        mime: recordedMime,
      });
      if (!alive.current) return;
      const name = recordingFor.name;
      setRecordingFor(null);
      setRecState("idle");
      setRecordedUri(null);
      setNotice(`✓ ${T("dindi.cheerSentTo", { name })}`);
      loadCheers(identity);
    } catch (e) {
      if (!alive.current) return;
      setRecError(errorText(e.message));
      setRecState("recorded");
    }
  }

  async function closeRecorder() {
    if (recState === "sending") return;
    if (recState === "recording") {
      try {
        await recorder.stop();
      } catch (e) {
        // ignore
      }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
    if (playingCheer === "preview") player.pause();
    setRecordingFor(null);
    setRecState("idle");
    setRecordedUri(null);
    setRecError(null);
  }

  function errorText(code) {
    if (code === "not_configured") return T("dindi.serverNotSet");
    if (code === "timeout") return T("dindi.serverTimeout");
    if (code === "not_in_dindi") return T("dindi.notInDindi");
    return T("dindi.serverError");
  }

  const selfFallback = {
    id: identity?.deviceId || "me",
    name: identity?.name || profileName || T("you"),
    km: Math.floor(km),
    me: true,
  };
  // Always show our own latest km, even before the server has caught up
  const list = (members.length ? members : [selfFallback]).map((m) =>
    m.me ? { ...m, km: Math.max(Number(m.km) || 0, Math.floor(km)) } : m
  );
  const total = list.reduce((sum, m) => sum + (Number(m.km) || 0), 0);
  const modalVisible = namePrompt || !!joinInfo;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.heading}>{T("dindi.heading")}</Text>

        {completed && (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{T("dindi.yatraComplete")}</Text>
          </View>
        )}

        <View style={styles.total}>
          <Text style={styles.white}>{T("dindi.walkedTogether")}</Text>
          <Text style={[styles.white, styles.totalKm]}>
            {N(Math.floor(total))} {T("km")}
          </Text>
        </View>

        <Pressable style={[styles.addBtn, busy && { opacity: 0.6 }]} disabled={busy} onPress={startAddPeople}>
          <Text style={styles.addText}>
            {busy ? T("pleaseWait") : `👥 ${T("dindi.addPeople")}`}
          </Text>
        </Pressable>

        {notice && (
          <View style={styles.notice}>
            <Text style={styles.noticeText} selectable>
              {notice}
            </Text>
          </View>
        )}

        {error && (
          <Pressable style={styles.errorBox} onPress={() => identity?.name && refresh(identity, identity.name)}>
            <Text style={styles.errorText}>{errorText(error)}</Text>
            <Text style={styles.retryText}>{T("retry")}</Text>
          </Pressable>
        )}

        {list.map((m, i) => {
          const from = m.me ? null : latestFrom(m.id);
          const to = m.me ? null : latestTo(m.id);
          const playingThis = from && playingCheer === from.id && audioStatus?.playing;
          return (
            <View key={m.id} style={styles.member}>
              <Pressable
                testID={m.me ? "dindi-member-you" : `dindi-member-${m.id}`}
                style={styles.row2}
                onPress={() => (m.me ? onOpenProfile && onOpenProfile() : onOpenMember && onOpenMember(m))}
              >
                <View style={[styles.avatar, { backgroundColor: COLORS[i % COLORS.length] }]}>
                  <Text style={styles.avatarText}>{(m.name || "?").trim().charAt(0).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName}>{m.name}</Text>
                  <Text style={styles.role}>{m.me ? (identity?.name ? T("you") : "") : T("dindi.inYourDindi")}</Text>
                </View>
                <Text style={styles.km}>
                  {N(Math.floor(m.km))} {T("km")}
                </Text>
              </Pressable>
              <View style={styles.bar}>
                <View style={[styles.fill, { width: `${Math.min(100, (m.km / endKm) * 100)}%` }]} />
              </View>

              {!m.me && (
                <View style={styles.actions}>
                  {from && (
                    <Pressable style={[styles.actionBtn, styles.hearBtn]} onPress={() => playCheer(from)}>
                      <Text style={styles.hearText}>
                        {playingThis
                          ? `⏸ ${T("stop")}`
                          : `▶ ${T("dindi.hearCheer")}${from.heard ? "" : ` • ${T("dindi.new")}`}`}
                      </Text>
                    </Pressable>
                  )}
                  <Pressable style={[styles.actionBtn, styles.replyBtn]} onPress={() => openRecorder(m)}>
                    <Text style={styles.replyText}>{`🎤 ${T("dindi.reply")}`}</Text>
                  </Pressable>
                </View>
              )}
              {!m.me && to && (
                <Text style={styles.sentNote}>{`✓ ${T("dindi.cheerSent")}`}</Text>
              )}
            </View>
          );
        })}

        {list.length <= 1 && status === "ready" && (
          <Text style={styles.hint}>{T("dindi.emptyHint")}</Text>
        )}
      </ScrollView>

      {/* Ask for a name / confirm joining a dindi */}
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={closeModal}>
        <View style={styles.shade}>
          <View style={styles.sheet}>
            {joinInfo ? (
              <>
                <Text style={styles.heading}>{T("dindi.joinTitle")}</Text>
                <Text style={styles.modalText}>
                  {T("dindi.invitedYou", { name: joinInfo.referrerName })}
                </Text>
                <TextInput
                  style={styles.input}
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder={T("dindi.yourName")}
                  placeholderTextColor="#8a948d"
                  maxLength={40}
                  autoFocus
                />
                <Pressable
                  style={[styles.primary, (busy || !nameInput.trim()) && { opacity: 0.5 }]}
                  disabled={busy || !nameInput.trim()}
                  onPress={confirmJoin}
                >
                  <Text style={styles.primaryText}>{busy ? T("pleaseWait") : T("dindi.join")}</Text>
                </Pressable>
                <Pressable style={styles.secondary} onPress={closeModal}>
                  <Text style={styles.secondaryText}>{T("dindi.notNow")}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.heading}>{T("dindi.yourName")}</Text>
                <Text style={styles.modalText}>{T("dindi.nameHint")}</Text>
                <TextInput
                  style={styles.input}
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder={T("dindi.yourName")}
                  placeholderTextColor="#8a948d"
                  maxLength={40}
                  autoFocus
                />
                <Pressable
                  style={[styles.primary, (busy || !nameInput.trim()) && { opacity: 0.5 }]}
                  disabled={busy || !nameInput.trim()}
                  onPress={saveNameAndInvite}
                >
                  <Text style={styles.primaryText}>{T("dindi.next")}</Text>
                </Pressable>
                <Pressable style={styles.secondary} onPress={closeModal}>
                  <Text style={styles.secondaryText}>{T("cancel")}</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Record a voice cheer for one member */}
      <Modal visible={!!recordingFor} transparent animationType="slide" onRequestClose={closeRecorder}>
        <View style={styles.shade}>
          <View style={styles.sheet}>
            <Text style={styles.heading}>{T("dindi.sendCheer")}</Text>
            <Text style={styles.modalText}>
              {recordingFor ? T("dindi.willHearVoice", { name: recordingFor.name }) : ""}
            </Text>

            {recState === "recording" ? (
              <>
                <Text style={styles.timer}>{formatTime(recorderState.durationMillis)}</Text>
                <Pressable style={styles.primary} onPress={stopRecording}>
                  <Text style={styles.primaryText}>{`⏹ ${T("stop")}`}</Text>
                </Pressable>
              </>
            ) : recState === "recorded" || recState === "sending" ? (
              <>
                <Text style={styles.timer}>{formatTime(recordedDuration)}</Text>
                <Pressable
                  style={[styles.secondaryBtn, recState === "sending" && { opacity: 0.5 }]}
                  disabled={recState === "sending"}
                  onPress={previewRecording}
                >
                  <Text style={styles.secondaryBtnText}>{`▶ ${T("listen")}`}</Text>
                </Pressable>
                <Pressable
                  style={[styles.primary, recState === "sending" && { opacity: 0.6 }]}
                  disabled={recState === "sending"}
                  onPress={sendRecording}
                >
                  <Text style={styles.primaryText}>{recState === "sending" ? T("dindi.sending") : T("dindi.send")}</Text>
                </Pressable>
                <Pressable
                  style={styles.secondary}
                  disabled={recState === "sending"}
                  onPress={() => {
                    setRecordedUri(null);
                    setRecState("idle");
                    setRecError(null);
                  }}
                >
                  <Text style={styles.secondaryText}>{T("dindi.recordAgain")}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.modalText}>{T("dindi.recordHint")}</Text>
                <Pressable style={styles.primary} onPress={startRecording}>
                  <Text style={styles.primaryText}>{`🎤 ${T("dindi.record")}`}</Text>
                </Pressable>
              </>
            )}

            {recError && <Text style={styles.recError}>{recError}</Text>}
            {recState !== "sending" && (
              <Pressable style={styles.secondary} onPress={closeRecorder}>
                <Text style={styles.secondaryText}>{T("cancel")}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 18, paddingTop: 16, gap: 10 },
  heading: { fontSize: 26, fontWeight: "bold", color: INK, textAlign: "center" },
  white: { color: "white" },
  total: { backgroundColor: GREEN, borderRadius: 22, padding: 14, alignItems: "center" },
  totalKm: { fontSize: 40, fontWeight: "bold" },
  addBtn: { backgroundColor: GREEN, borderWidth: 2, borderColor: INK, borderRadius: 30, paddingVertical: 12, paddingHorizontal: 14, alignItems: "center" },
  addText: { color: "white", fontSize: 17, fontWeight: "bold", textAlign: "center" },
  notice: { backgroundColor: "#EAF4EE", borderWidth: 2, borderColor: GREEN, borderRadius: 16, padding: 12 },
  noticeText: { color: INK, fontSize: 15, textAlign: "center" },
  errorBox: { backgroundColor: "#FFF4E5", borderWidth: 2, borderColor: "#D9822B", borderRadius: 16, padding: 12, alignItems: "center" },
  errorText: { color: INK, fontSize: 15, textAlign: "center" },
  retryText: { color: GREEN, fontWeight: "bold", marginTop: 4 },
  member: { borderWidth: 2, borderColor: "#d5ddd6", borderRadius: 22, padding: 12, gap: 10 },
  row2: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 22, fontWeight: "bold", color: INK },
  rowName: { fontSize: 19, fontWeight: "bold", color: INK },
  role: { color: "#4a5a50" },
  km: { fontSize: 19, fontWeight: "bold", color: INK },
  bar: { height: 10, borderRadius: 5, backgroundColor: "#ddd", overflow: "hidden" },
  fill: { height: 10, backgroundColor: GREEN },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  actionBtn: { flexGrow: 1, alignItems: "center", borderRadius: 20, paddingVertical: 9, paddingHorizontal: 12, borderWidth: 2 },
  hearBtn: { backgroundColor: GREEN, borderColor: GREEN },
  hearText: { color: "white", fontSize: 15, fontWeight: "bold" },
  replyBtn: { backgroundColor: SAFFRON, borderColor: INK },
  replyText: { color: INK, fontSize: 15, fontWeight: "bold" },
  sentNote: { color: GREEN, fontSize: 13, fontWeight: "bold" },
  hint: { fontSize: 15, color: "#4a5a50", textAlign: "center", lineHeight: 22 },
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0006" },
  sheet: { backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, alignItems: "center", gap: 10 },
  modalText: { fontSize: 17, lineHeight: 25, textAlign: "center", color: INK },
  input: { alignSelf: "stretch", borderWidth: 2, borderColor: GREEN, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, fontSize: 19, color: INK },
  primary: { alignSelf: "stretch", alignItems: "center", backgroundColor: SAFFRON, borderWidth: 2, borderColor: INK, borderRadius: 30, padding: 14 },
  primaryText: { fontSize: 19, fontWeight: "bold", color: INK },
  secondaryBtn: { alignSelf: "stretch", alignItems: "center", backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 30, padding: 12 },
  secondaryBtnText: { fontSize: 18, fontWeight: "bold", color: GREEN },
  secondary: { padding: 8 },
  secondaryText: { fontSize: 17, fontWeight: "bold", color: GREEN },
  timer: { fontSize: 34, fontWeight: "bold", color: INK },
  recError: { fontSize: 15, color: "#B00020", textAlign: "center" },
});
