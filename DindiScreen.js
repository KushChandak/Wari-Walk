// The Dindi tab: the shared group of family and friends.
// Members and voice cheers come from the Dindi server (see dindi.js and ../wari-walk-server).
import { useEffect, useRef, useState } from "react";
import { Image, Modal, Platform, Pressable, ScrollView, Share, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import { useFonts } from "expo-font";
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

const GREEN = "#1E5B43", GREEN_SOFT = "#EAF3EE", GREEN_MIST = "#F4F8F5";
const SAFFRON = "#FFB347", SAFFRON_SOFT = "#FFF1DC";
const INK = "#14241C", MUTED = "#5E6F66", LINE = "#E4ECE7", RED = "#C0392B";
const COLORS = ["#FFE0B2", "#D6E9F5", "#F8D7D7", "#DCEFD0", "#EADCF5", "#FBE7B8"];
const MAX_RECORD_MS = 15000;
const WALKER = require("./assets/wari/setup-walker.png");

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
  const [fontsLoaded] = useFonts({
    Baloo2_500Medium: require("./assets/fonts/Baloo2_500Medium.ttf"),
    Baloo2_700Bold: require("./assets/fonts/Baloo2_700Bold.ttf"),
    Baloo2_800ExtraBold: require("./assets/fonts/Baloo2_800ExtraBold.ttf"),
  });
  const bold = fontsLoaded ? { fontFamily: "Baloo2_700Bold" } : { fontWeight: "bold" };
  const medium = fontsLoaded ? { fontFamily: "Baloo2_500Medium" } : null;
  const extraBold = fontsLoaded ? { fontFamily: "Baloo2_800ExtraBold" } : { fontWeight: "800" };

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
  const alone = list.length <= 1;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[styles.overline, bold]}>WARI WALK</Text>
          <Text style={[styles.heading, extraBold]}>{T("dindi.heading")}</Text>
          <Text style={[styles.subtitle, medium]}>{T("dindi.subtitle")}</Text>
        </View>

        {completed && (
          <View style={styles.notice}>
            <Text style={[styles.noticeText, medium]}>{T("dindi.yatraComplete")}</Text>
          </View>
        )}

        {/* Hero: total distance + member avatars */}
        <View style={styles.hero}>
          <View style={styles.heroCircleA} pointerEvents="none" />
          <View style={styles.heroCircleB} pointerEvents="none" />
          <View style={styles.heroTop}>
            <Text style={[styles.heroLabel, medium]}>{T("dindi.walkedTogether")}</Text>
            <View style={styles.heroFlag}>
              <Text style={{ fontSize: 18 }}>🚩</Text>
            </View>
          </View>
          <View style={styles.heroRow}>
            <Text style={[styles.heroKm, extraBold]}>{N(Math.floor(total))}</Text>
            <Text style={[styles.heroUnit, bold]}>{T("km")}</Text>
          </View>
          <View style={styles.heroAvatars}>
            {list.slice(0, 5).map((m, i) => (
              <View
                key={m.id}
                style={[styles.heroAvatar, { backgroundColor: COLORS[i % COLORS.length], marginLeft: i === 0 ? 0 : -10 }]}
              >
                <Text style={[styles.heroAvatarText, bold]}>{(m.name || "?").trim().charAt(0).toUpperCase()}</Text>
              </View>
            ))}
            {list.length > 5 && (
              <View style={[styles.heroAvatar, styles.heroAvatarMore, { marginLeft: -10 }]}>
                <Text style={[styles.heroAvatarText, bold]}>{`+${N(list.length - 5)}`}</Text>
              </View>
            )}
          </View>
        </View>

        {notice && (
          <View style={styles.notice}>
            <Text style={[styles.noticeText, medium]} selectable>
              {notice}
            </Text>
          </View>
        )}

        {error && (
          <Pressable style={styles.errorBox} onPress={() => identity?.name && refresh(identity, identity.name)}>
            <Text style={[styles.errorText, medium]}>{errorText(error)}</Text>
            <Text style={[styles.retryText, bold]}>{T("retry")}</Text>
          </Pressable>
        )}

        {alone && status === "ready" ? (
          /* Empty state: nobody in the dindi yet */
          <View style={styles.emptyCard}>
            <View style={styles.emptyArtWrap}>
              <Image source={WALKER} style={styles.emptyArt} resizeMode="contain" />
            </View>
            <Text style={[styles.emptyTitle, bold]}>{T("dindi.emptyTitle")}</Text>
            <Text style={[styles.emptyText, medium]}>{T("dindi.emptyHint")}</Text>
            <Pressable style={[styles.emptyBtn, busy && { opacity: 0.6 }]} disabled={busy} onPress={startAddPeople}>
              <Text style={[styles.emptyBtnText, bold]}>{busy ? T("pleaseWait") : T("dindi.addPeople")}</Text>
            </Pressable>
          </View>
        ) : (
          /* Add people card */
          <Pressable style={[styles.addCard, busy && { opacity: 0.6 }]} disabled={busy} onPress={startAddPeople}>
            <Text style={[styles.addCardText, bold]}>{busy ? T("pleaseWait") : T("dindi.addPeople")}</Text>
            <View style={styles.addPlus}>
              <Text style={[styles.addPlusText, bold]}>＋</Text>
            </View>
          </Pressable>
        )}

        <Text style={[styles.sectionLabel, bold]}>{T("dindi.members")}</Text>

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
                      <Text style={[styles.avatarText, bold]}>{(m.name || "?").trim().charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowName, bold]} numberOfLines={1}>
                        {m.name}
                      </Text>
                      {m.me ? (
                        <View style={styles.youChip}>
                          <Text style={[styles.youChipText, bold]}>{T("you")}</Text>
                        </View>
                      ) : (
                        <Text style={[styles.role, medium]}>{T("dindi.inYourDindi")}</Text>
                      )}
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={[styles.km, bold]}>{N(Math.floor(m.km))}</Text>
                      <Text style={[styles.kmUnit, medium]}>{T("km")}</Text>
                    </View>
                  </Pressable>
                  <View style={styles.bar}>
                    <View style={[styles.fill, { width: `${Math.min(100, (m.km / endKm) * 100)}%` }]} />
                  </View>

                  {!m.me && (
                    <View style={styles.actions}>
                      {from && (
                        <Pressable style={[styles.actionBtn, styles.hearBtn]} onPress={() => playCheer(from)}>
                          <Text style={[styles.hearText, bold]}>
                            {playingThis
                              ? `⏸ ${T("stop")}`
                              : `▶ ${T("dindi.hearCheer")}${from.heard ? "" : ` • ${T("dindi.new")}`}`}
                          </Text>
                        </Pressable>
                      )}
                      <Pressable style={[styles.actionBtn, styles.replyBtn]} onPress={() => openRecorder(m)}>
                        <Text style={[styles.replyText, bold]}>{`🎤 ${T("dindi.reply")}`}</Text>
                      </Pressable>
                    </View>
                  )}
                  {!m.me && to && <Text style={[styles.sentNote, bold]}>{`✓ ${T("dindi.cheerSent")}`}</Text>}
                </View>
              );
            })}
      </ScrollView>

      {/* Ask for a name / confirm joining a dindi */}
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={closeModal}>
        <View style={styles.shade}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            {joinInfo ? (
              <>
                <Text style={[styles.sheetTitle, bold]}>{T("dindi.joinTitle")}</Text>
                <Text style={[styles.modalText, medium]}>
                  {T("dindi.invitedYou", { name: joinInfo.referrerName })}
                </Text>
                <TextInput
                  style={[styles.input, medium]}
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder={T("dindi.yourName")}
                  placeholderTextColor="#8a948d"
                  maxLength={40}
                  autoFocus
                />
                <Pressable
                  style={[styles.primary, (busy || !nameInput.trim()) && { opacity: 0.45 }]}
                  disabled={busy || !nameInput.trim()}
                  onPress={confirmJoin}
                >
                  <Text style={[styles.primaryText, bold]}>{busy ? T("pleaseWait") : T("dindi.join")}</Text>
                </Pressable>
                <Pressable style={styles.secondary} onPress={closeModal}>
                  <Text style={[styles.secondaryText, bold]}>{T("dindi.notNow")}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={[styles.sheetTitle, bold]}>{T("dindi.yourName")}</Text>
                <Text style={[styles.modalText, medium]}>{T("dindi.nameHint")}</Text>
                <TextInput
                  style={[styles.input, medium]}
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder={T("dindi.yourName")}
                  placeholderTextColor="#8a948d"
                  maxLength={40}
                  autoFocus
                />
                <Pressable
                  style={[styles.primary, (busy || !nameInput.trim()) && { opacity: 0.45 }]}
                  disabled={busy || !nameInput.trim()}
                  onPress={saveNameAndInvite}
                >
                  <Text style={[styles.primaryText, bold]}>{T("dindi.next")}</Text>
                </Pressable>
                <Pressable style={styles.secondary} onPress={closeModal}>
                  <Text style={[styles.secondaryText, bold]}>{T("cancel")}</Text>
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
            <View style={styles.handle} />
            <Text style={[styles.sheetTitle, bold]}>{T("dindi.sendCheer")}</Text>
            <Text style={[styles.modalText, medium]}>
              {recordingFor ? T("dindi.willHearVoice", { name: recordingFor.name }) : ""}
            </Text>

            {recState === "recording" ? (
              <>
                <Text style={[styles.timer, extraBold]}>{formatTime(recorderState.durationMillis)}</Text>
                <Pressable style={[styles.primary, styles.stopBtn]} onPress={stopRecording}>
                  <Text style={[styles.primaryText, bold]}>{`⏹ ${T("stop")}`}</Text>
                </Pressable>
              </>
            ) : recState === "recorded" || recState === "sending" ? (
              <>
                <Text style={[styles.timer, extraBold]}>{formatTime(recordedDuration)}</Text>
                <Pressable
                  style={[styles.secondaryBtn, recState === "sending" && { opacity: 0.5 }]}
                  disabled={recState === "sending"}
                  onPress={previewRecording}
                >
                  <Text style={[styles.secondaryBtnText, bold]}>{`▶ ${T("listen")}`}</Text>
                </Pressable>
                <Pressable
                  style={[styles.primary, recState === "sending" && { opacity: 0.6 }]}
                  disabled={recState === "sending"}
                  onPress={sendRecording}
                >
                  <Text style={[styles.primaryText, bold]}>{recState === "sending" ? T("dindi.sending") : T("dindi.send")}</Text>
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
                  <Text style={[styles.secondaryText, bold]}>{T("dindi.recordAgain")}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={[styles.modalText, medium]}>{T("dindi.recordHint")}</Text>
                <Pressable style={styles.primary} onPress={startRecording}>
                  <Text style={[styles.primaryText, bold]}>{`🎤 ${T("dindi.record")}`}</Text>
                </Pressable>
              </>
            )}

            {recError && <Text style={styles.recError}>{recError}</Text>}
            {recState !== "sending" && (
              <Pressable style={styles.secondary} onPress={closeRecorder}>
                <Text style={[styles.secondaryText, bold]}>{T("cancel")}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28, gap: 14 },
  header: { gap: 2 },
  overline: { fontSize: 11, letterSpacing: 1.6, color: "#7C9488" },
  heading: { fontSize: 30, lineHeight: 36, color: INK },
  subtitle: { fontSize: 15, color: MUTED, marginTop: 1 },
  white: { color: "white" },

  hero: {
    backgroundColor: GREEN,
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 16,
    overflow: "hidden",
    elevation: 4,
    shadowColor: "#0E3A29",
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
  },
  heroCircleA: { position: "absolute", width: 190, height: 190, borderRadius: 95, backgroundColor: "rgba(255,255,255,0.06)", top: -80, right: -50 },
  heroCircleB: { position: "absolute", width: 140, height: 140, borderRadius: 70, backgroundColor: "rgba(255,255,255,0.05)", bottom: -70, left: -40 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroLabel: { fontSize: 15, color: "rgba(255,255,255,0.78)" },
  heroFlag: { width: 38, height: 38, borderRadius: 19, backgroundColor: SAFFRON, alignItems: "center", justifyContent: "center" },
  heroRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 2 },
  heroKm: { fontSize: 56, lineHeight: 62, color: "white" },
  heroUnit: { fontSize: 22, color: "rgba(255,255,255,0.85)", marginBottom: 10 },
  heroAvatars: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  heroAvatar: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: GREEN },
  heroAvatarMore: { backgroundColor: "rgba(255,255,255,0.22)" },
  heroAvatarText: { fontSize: 13, color: INK },

  notice: { backgroundColor: GREEN_SOFT, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11 },
  noticeText: { color: INK, fontSize: 15, textAlign: "center", lineHeight: 21 },
  errorBox: { backgroundColor: "#FFF4E5", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, alignItems: "center" },
  errorText: { color: INK, fontSize: 15, textAlign: "center", lineHeight: 21 },
  retryText: { color: GREEN, fontSize: 15, marginTop: 4 },

  addCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: GREEN_SOFT, borderRadius: 22, paddingVertical: 12, paddingLeft: 18, paddingRight: 12 },
  addCardText: { flex: 1, fontSize: 18, color: GREEN },
  addPlus: { width: 32, height: 32, borderRadius: 16, backgroundColor: GREEN, alignItems: "center", justifyContent: "center" },
  addPlusText: { color: "white", fontSize: 19, lineHeight: 22 },

  sectionLabel: { fontSize: 13, letterSpacing: 1.2, color: "#7C9488", marginTop: 2, marginBottom: -4 },

  member: {
    backgroundColor: "white",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: LINE,
    padding: 15,
    gap: 11,
    elevation: 1,
    shadowColor: "#143F2E",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  row2: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 22, color: INK },
  rowName: { fontSize: 19, color: INK },
  role: { fontSize: 13, color: MUTED },
  youChip: { alignSelf: "flex-start", backgroundColor: GREEN_SOFT, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 1, marginTop: 2 },
  youChipText: { fontSize: 12, color: GREEN },
  km: { fontSize: 22, lineHeight: 24, color: GREEN },
  kmUnit: { fontSize: 12, color: MUTED },
  bar: { height: 8, borderRadius: 4, backgroundColor: "#EDF2EE", overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: GREEN },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  actionBtn: { flexGrow: 1, alignItems: "center", justifyContent: "center", borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12 },
  hearBtn: { backgroundColor: GREEN },
  hearText: { color: "white", fontSize: 15 },
  replyBtn: { backgroundColor: SAFFRON_SOFT },
  replyText: { color: INK, fontSize: 15 },
  sentNote: { color: GREEN, fontSize: 13 },

  emptyCard: { alignItems: "center", backgroundColor: GREEN_MIST, borderRadius: 28, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 20, gap: 8 },
  emptyArtWrap: { width: 116, height: 116, borderRadius: 58, backgroundColor: GREEN_SOFT, alignItems: "center", justifyContent: "center", overflow: "hidden", marginBottom: 4 },
  emptyArt: { width: 54, height: 124, marginTop: 10 },
  emptyTitle: { fontSize: 21, color: INK, textAlign: "center" },
  emptyText: { fontSize: 14, color: MUTED, textAlign: "center", lineHeight: 21 },
  emptyBtn: { alignSelf: "stretch", alignItems: "center", backgroundColor: GREEN, borderRadius: 18, paddingVertical: 14, marginTop: 6 },
  emptyBtnText: { color: "white", fontSize: 18 },

  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#00000055" },
  sheet: { backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 10, paddingBottom: 32, alignItems: "center", gap: 10 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#DCE5DF", marginBottom: 6 },
  sheetTitle: { fontSize: 24, color: INK, textAlign: "center" },
  modalText: { fontSize: 16, lineHeight: 24, textAlign: "center", color: MUTED },
  input: { alignSelf: "stretch", backgroundColor: GREEN_MIST, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, fontSize: 18, color: INK },
  primary: { alignSelf: "stretch", alignItems: "center", backgroundColor: GREEN, borderRadius: 16, paddingVertical: 14, marginTop: 2 },
  primaryText: { fontSize: 18, color: "white" },
  stopBtn: { backgroundColor: RED },
  secondaryBtn: { alignSelf: "stretch", alignItems: "center", backgroundColor: "white", borderWidth: 1, borderColor: LINE, borderRadius: 16, paddingVertical: 12 },
  secondaryBtnText: { fontSize: 17, color: GREEN },
  secondary: { paddingVertical: 8, paddingHorizontal: 12 },
  secondaryText: { fontSize: 16, color: MUTED },
  timer: { fontSize: 40, lineHeight: 46, color: INK },
  recError: { fontSize: 14, color: RED, textAlign: "center" },
});
