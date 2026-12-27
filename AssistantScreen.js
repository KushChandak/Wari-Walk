// The voice assistant: a living orb in the centre, four quick buttons at the
// bottom. Tap the orb to speak; the reply is spoken and shown as one caption.
// The server calls Sarvam: Saaras (speech to text), Prism (safety check),
// Sarvam 105B (the answer) and Bulbul (the spoken reply).
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFonts } from "expo-font";
import AssistantOrb from "./AssistantOrb";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { askAssistant } from "./assistant";
import { loadIdentity } from "./dindi";
import { localizeDigits, makeT } from "./i18n";

const GREEN = "#1E5B43", GREEN_SOFT = "#EAF3EE", GREEN_MIST = "#F4F8F5";
const SAFFRON_SOFT = "#FFF4E5", SAFFRON_LINE = "#F2D2A8";
const INK = "#14241C", MUTED = "#5E6F66", RED = "#C0392B";
const MAX_RECORD_MS = 25000; // Saaras REST accepts up to 30 seconds

function mimeForUri(uri) {
  const u = (uri || "").toLowerCase();
  if (u.endsWith(".webm")) return "audio/webm";
  if (u.endsWith(".3gp")) return "audio/3gpp";
  if (u.endsWith(".wav")) return "audio/wav";
  if (u.endsWith(".mp3")) return "audio/mpeg";
  return Platform.OS === "web" ? "audio/webm" : "audio/mp4";
}

export default function AssistantScreen({ visible, lang, context, mood, trusted, onSaveTrusted, onClose }) {
  const T = makeT(lang);
  const N = (n) => localizeDigits(lang, n);
  const [fontsLoaded] = useFonts({
    Baloo2_500Medium: require("./assets/fonts/Baloo2_500Medium.ttf"),
    Baloo2_700Bold: require("./assets/fonts/Baloo2_700Bold.ttf"),
  });
  const bold = fontsLoaded ? { fontFamily: "Baloo2_700Bold" } : { fontWeight: "bold" };
  const medium = fontsLoaded ? { fontFamily: "Baloo2_500Medium" } : null;

  const [deviceId, setDeviceId] = useState(null);
  const [messages, setMessages] = useState([]); // { id, role, text, audioUrl?, greeting? }
  const [state, setState] = useState("idle"); // idle | recording | thinking
  const [error, setError] = useState(null);
  const [sos, setSos] = useState(false); // show the "call someone you trust" card
  const [trustedForm, setTrustedForm] = useState(null); // { name, phone } while editing
  const [playingId, setPlayingId] = useState(null);

  const player = useAudioPlayer(null);
  const audioStatus = useAudioPlayerStatus(player);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);

  const alive = useRef(true);
  const stopping = useRef(false);
  const requestSeq = useRef(0); // bumps on open/close so a late reply is ignored
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  useEffect(() => {
    alive.current = true;
    loadIdentity()
      .then((id) => {
        if (alive.current) setDeviceId(id.deviceId);
      })
      .catch(() => {});
    return () => {
      alive.current = false;
      if (recorder.getStatus().isRecording) recorder.stop().catch(() => {});
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    };
  }, []);

  // Each time the screen opens: a fresh conversation with a greeting for the mood
  useEffect(() => {
    if (!visible) return;
    requestSeq.current += 1;
    setError(null);
    setSos(false);
    setState("idle");
    setTrustedForm(null);
    const key =
      mood === "good"
        ? "assistant.greetGood"
        : mood === "okay"
          ? "assistant.greetOkay"
          : mood === "not_good"
            ? "assistant.greetNotGood"
            : "assistant.greetHello";
    setMessages([{ id: "greet", role: "assistant", text: T(key), greeting: true }]);
  }, [visible, mood]);

  // Closing the screen: stop recording and playback
  useEffect(() => {
    if (visible) return;
    requestSeq.current += 1;
    if (recorder.getStatus().isRecording) {
      recorder.stop().catch(() => {});
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
    player.pause();
    setPlayingId(null);
    setState("idle");
  }, [visible]);

  // Stop recording automatically at 25 seconds and send
  useEffect(() => {
    if (state === "recording" && recorderState.durationMillis >= MAX_RECORD_MS) {
      stopAndSend();
    }
  }, [state, recorderState.durationMillis]);

  // A reply finished playing
  useEffect(() => {
    if (audioStatus?.didJustFinish) setPlayingId(null);
  }, [audioStatus?.didJustFinish]);

  function formatTime(ms) {
    const s = Math.max(0, Math.round((ms || 0) / 1000));
    return N(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
  }

  function errorText(e) {
    const code = (e && (e.code || e.message)) || "";
    if (code === "assistant_limit") return T("assistant.limit");
    if (code === "assistant_not_configured") return T("assistant.notConfigured");
    if (code === "timeout") return T("assistant.timeout");
    if (code === "no_speech") return T("assistant.noSpeech");
    return T("assistant.error");
  }

  function playUrl(url, id) {
    player.replace({ uri: url });
    player.play();
    setPlayingId(id);
  }

  function toggleMessageAudio(m) {
    if (!m?.audioUrl) return;
    if (playingId === m.id) {
      if (audioStatus?.playing) {
        player.pause();
        setPlayingId(null);
        return;
      }
      if (audioStatus?.didJustFinish || (audioStatus?.duration > 0 && audioStatus.currentTime >= audioStatus.duration - 0.2)) {
        player.seekTo(0);
      }
      player.play();
      setPlayingId(m.id);
      return;
    }
    playUrl(m.audioUrl, m.id);
  }

  async function send({ audioUri, audioMime, text }) {
    if (!deviceId) {
      setError(T("assistant.error"));
      return;
    }
    setState("thinking");
    setError(null);
    const seq = requestSeq.current;
    const history = messages
      .filter((m) => !m.greeting)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.text }));
    try {
      const res = await askAssistant({
        deviceId,
        lang,
        audioUri,
        audioMime,
        text,
        history,
        context,
        trustedName: trusted?.name || "",
        mood: mood || "",
      });
      if (!alive.current || seq !== requestSeq.current) return;
      const stamp = Date.now();
      const userMsg = { id: `u${stamp}`, role: "user", text: res.transcript };
      const replyMsg = { id: `a${stamp}`, role: "assistant", text: res.reply, audioUrl: res.audioUrl };
      setMessages((old) => [...old, userMsg, replyMsg]);
      setState("idle");
      if (res.triage?.callFamily) setSos(true);
      if (res.audioUrl) playUrl(res.audioUrl, replyMsg.id);
    } catch (e) {
      if (!alive.current || seq !== requestSeq.current) return;
      setError(errorText(e));
      setState("idle");
    }
  }

  async function startRecording() {
    if (state === "thinking") return;
    setError(null);
    setSos(false);
    player.pause();
    setPlayingId(null);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setError(T("assistant.micPermission"));
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!visibleRef.current) return;
      recorder.record();
      setState("recording");
    } catch (e) {
      if (!visibleRef.current) return;
      setError(T("assistant.recordFailed"));
      setState("idle");
    }
  }

  async function stopAndSend() {
    if (state !== "recording" || stopping.current) return;
    stopping.current = true;
    const seq = requestSeq.current;
    try {
      await recorder.stop();
      const uri = recorder.uri || recorderState.url;
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      if (seq !== requestSeq.current) return;
      if (!uri) {
        setError(T("assistant.recordFailed"));
        setState("idle");
        return;
      }
      await send({ audioUri: uri, audioMime: mimeForUri(uri) });
    } catch (e) {
      if (seq !== requestSeq.current) return;
      setError(T("assistant.error"));
      setState("idle");
    } finally {
      stopping.current = false;
    }
  }

  function callNumber(phone) {
    const clean = String(phone || "").replace(/[^0-9+]/g, "");
    if (!clean) return;
    Linking.openURL("tel:" + clean).catch(() => {});
  }

  function saveTrustedForm() {
    if (!trustedForm) return;
    const name = trustedForm.name.trim();
    const phone = trustedForm.phone.trim();
    if (!name || phone.replace(/[^0-9]/g, "").length < 3) return;
    onSaveTrusted?.({ name, phone });
    setTrustedForm(null);
  }

  const chips = [
    { key: "steps", shortKey: "assistant.shortSteps", icon: "👣", onPress: () => send({ text: T("assistant.chipSteps") }) },
    { key: "pain", shortKey: "assistant.shortPain", icon: "🦵", onPress: () => send({ text: T("assistant.chipPain") }) },
    { key: "tired", shortKey: "assistant.shortTired", icon: "😌", onPress: () => send({ text: T("assistant.chipTired") }) },
    { key: "help", shortKey: "assistant.shortHelp", icon: "🆘", sos: true, onPress: () => setSos(true) },
  ];

  const busy = state === "thinking";
  const recording = state === "recording";
  const speaking = !!playingId && !!audioStatus?.playing;
  const orbState = recording ? "listening" : busy ? "thinking" : speaking ? "speaking" : "idle";
  const canSave = !!trustedForm && !!trustedForm.name.trim() && trustedForm.phone.replace(/[^0-9]/g, "").length >= 3;

  // The caption shows only the latest exchange (not a chat list)
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant") || null;
  const lastUser = [...messages].reverse().find((m) => m.role === "user") || null;
  const playingLast = !!lastAssistant && playingId === lastAssistant.id && !!audioStatus?.playing;
  const statusText = recording
    ? `${T("assistant.listening")} · ${formatTime(recorderState.durationMillis)}`
    : busy
      ? T("assistant.thinking")
      : T("assistant.tapToSpeak");

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <Text style={[styles.title, bold]}>{T("assistant.title")}</Text>
          <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        {/* Centre: orb + status + one caption */}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.center} showsVerticalScrollIndicator={false}>
          <Pressable
            testID="assistant-mic"
            accessibilityRole="button"
            accessibilityLabel={recording ? T("assistant.listening") : T("assistant.tapToSpeak")}
            style={[styles.orbPress, busy && { opacity: 0.75 }]}
            disabled={busy}
            onPress={recording ? stopAndSend : startRecording}
          >
            <AssistantOrb size={224} state={orbState} />
            {recording && (
              <View style={styles.stopBadge} pointerEvents="none">
                <View style={styles.stopSquare} />
              </View>
            )}
          </Pressable>

          <View style={styles.statusRow}>
            {busy && <ActivityIndicator size="small" color={GREEN} />}
            <Text style={[styles.status, bold, recording && { color: RED }]}>{statusText}</Text>
          </View>

          <View style={styles.caption}>
            {lastUser && (
              <Text style={[styles.userSaid, medium]} numberOfLines={2}>
                {T("assistant.you")}: {lastUser.text}
              </Text>
            )}
            {lastAssistant && !busy && (
              <Text style={[styles.reply, medium]} numberOfLines={5}>
                {lastAssistant.text}
              </Text>
            )}
            {lastAssistant?.audioUrl && !busy && (
              <Pressable style={styles.replayBtn} onPress={() => toggleMessageAudio(lastAssistant)}>
                <Text style={[styles.replayText, bold]}>
                  {playingLast ? `⏸ ${T("assistant.stop")}` : `▶ ${T("assistant.replay")}`}
                </Text>
              </Pressable>
            )}
          </View>

          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
        </ScrollView>

        {/* Call card when Prism flags concern or SOS is tapped */}
        {sos && (
          <View style={styles.sosCard}>
            <Text style={[styles.sosTitle, bold]}>{T("assistant.sosTitle")}</Text>
            <Text style={[styles.sosText, medium]}>{T("assistant.sosText")}</Text>
            {trusted?.name ? (
              <Pressable style={styles.callBtn} onPress={() => callNumber(trusted.phone)}>
                <Text style={[styles.callBtnText, bold]}>📞 {T("assistant.callName", { name: trusted.name })}</Text>
              </Pressable>
            ) : (
              <Pressable style={styles.callBtn} onPress={() => setTrustedForm({ name: "", phone: "" })}>
                <Text style={[styles.callBtnText, bold]}>👤 {T("assistant.addTrusted")}</Text>
              </Pressable>
            )}
            <Pressable style={styles.call112Btn} onPress={() => callNumber("112")}>
              <Text style={[styles.call112Text, bold]}>🚨 {T("assistant.call112")}</Text>
            </Pressable>
          </View>
        )}

        {/* Trusted person */}
        <View style={styles.trustedRow}>
          {trusted?.name ? (
            <>
              <Pressable style={styles.trustedBtn} onPress={() => callNumber(trusted.phone)}>
                <Text style={[styles.trustedBtnText, bold]}>📞 {trusted.name}</Text>
              </Pressable>
              <Pressable onPress={() => setTrustedForm({ name: trusted.name, phone: trusted.phone })} hitSlop={8}>
                <Text style={[styles.editText, bold]}>{T("assistant.editTrusted")}</Text>
              </Pressable>
            </>
          ) : (
            <Pressable style={styles.addTrustedBtn} onPress={() => setTrustedForm({ name: "", phone: "" })} hitSlop={8}>
              <Text style={[styles.addTrustedText, bold]}>👤 {T("assistant.addTrusted")}</Text>
            </Pressable>
          )}
        </View>

        {/* Four quick buttons at the bottom */}
        <View style={styles.actions}>
          {chips.map((c) => (
            <Pressable
              key={c.key}
              style={[styles.actionBtn, c.sos && styles.actionBtnSos, busy && { opacity: 0.5 }]}
              disabled={busy}
              onPress={c.onPress}
            >
              <Text style={styles.actionIcon}>{c.icon}</Text>
              <Text style={[styles.actionLabel, bold, c.sos && styles.actionLabelSos]} numberOfLines={2}>
                {T(c.shortKey)}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.disclaimer}>{T("assistant.disclaimer")}</Text>

        {/* Trusted person form (name + phone saved only on this phone) */}
        {trustedForm && (
          <View style={styles.formShade}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setTrustedForm(null)} />
            <View style={styles.formCard}>
              <View style={styles.formHandle} />
              <Text style={[styles.formTitle, bold]}>{T("assistant.addTrusted")}</Text>
              <Text style={[styles.formHint, medium]}>{T("assistant.trustedHint")}</Text>
              <TextInput
                style={[styles.input, medium]}
                value={trustedForm.name}
                onChangeText={(v) => setTrustedForm((f) => ({ ...f, name: v }))}
                placeholder={T("assistant.trustedName")}
                placeholderTextColor="#8a948d"
                maxLength={40}
              />
              <TextInput
                style={[styles.input, medium]}
                value={trustedForm.phone}
                onChangeText={(v) => setTrustedForm((f) => ({ ...f, phone: v }))}
                placeholder={T("assistant.trustedPhone")}
                placeholderTextColor="#8a948d"
                keyboardType="phone-pad"
                maxLength={20}
              />
              <Pressable style={[styles.primary, !canSave && { opacity: 0.45 }]} disabled={!canSave} onPress={saveTrustedForm}>
                <Text style={[styles.primaryText, bold]}>{T("assistant.saveTrusted")}</Text>
              </Pressable>
              <Pressable style={styles.cancelBtn} onPress={() => setTrustedForm(null)}>
                <Text style={[styles.cancelText, bold]}>{T("cancel")}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "white" },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 46, paddingBottom: 4 },
  title: { fontSize: 22, color: INK },
  closeBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: GREEN_MIST, alignItems: "center", justifyContent: "center" },
  closeText: { fontSize: 17, fontWeight: "bold", color: GREEN },

  center: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, paddingVertical: 8, gap: 8 },
  orbPress: { alignItems: "center", justifyContent: "center" },
  stopBadge: {
    position: "absolute",
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
  stopSquare: { width: 15, height: 15, borderRadius: 3, backgroundColor: RED },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  status: { fontSize: 16, color: GREEN, textAlign: "center" },

  caption: { alignItems: "center", gap: 6, minHeight: 96, maxWidth: 340 },
  userSaid: { fontSize: 13, color: MUTED, textAlign: "center" },
  reply: { fontSize: 17, lineHeight: 25, color: INK, textAlign: "center" },
  replayBtn: { backgroundColor: GREEN_MIST, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6, marginTop: 2 },
  replayText: { fontSize: 14, color: GREEN },
  errorBox: { backgroundColor: "#FDECEA", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  errorText: { fontSize: 14, color: RED, textAlign: "center" },

  sosCard: { marginHorizontal: 16, marginBottom: 8, backgroundColor: SAFFRON_SOFT, borderWidth: 1, borderColor: SAFFRON_LINE, borderRadius: 22, padding: 14, gap: 7 },
  sosTitle: { fontSize: 18, color: INK, textAlign: "center" },
  sosText: { fontSize: 13, color: MUTED, textAlign: "center", lineHeight: 19 },
  callBtn: { backgroundColor: GREEN, borderRadius: 16, paddingVertical: 12, alignItems: "center" },
  callBtnText: { color: "white", fontSize: 16 },
  call112Btn: { backgroundColor: "white", borderWidth: 1, borderColor: "#F0C4BE", borderRadius: 16, paddingVertical: 10, alignItems: "center" },
  call112Text: { color: RED, fontSize: 15 },

  trustedRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, paddingBottom: 8 },
  trustedBtn: { backgroundColor: GREEN_SOFT, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 5 },
  trustedBtnText: { fontSize: 14, color: GREEN },
  editText: { fontSize: 13, color: MUTED },
  addTrustedBtn: { paddingHorizontal: 12, paddingVertical: 5 },
  addTrustedText: { fontSize: 13, color: MUTED },

  actions: { flexDirection: "row", gap: 8, paddingHorizontal: 16 },
  actionBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 76,
    backgroundColor: GREEN_MIST,
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  actionBtnSos: { backgroundColor: SAFFRON_SOFT },
  actionIcon: { fontSize: 22 },
  actionLabel: { fontSize: 12.5, lineHeight: 15, color: INK, textAlign: "center" },
  actionLabelSos: { color: "#8A4B0F" },
  disclaimer: { fontSize: 11, color: "#8A9A91", textAlign: "center", paddingTop: 8, paddingBottom: 18 },

  formShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "#00000055", justifyContent: "flex-end" },
  formCard: { backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 10, paddingBottom: 30, gap: 10 },
  formHandle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#DCE5DF", marginBottom: 8 },
  formTitle: { fontSize: 23, color: INK, textAlign: "center" },
  formHint: { fontSize: 14, color: MUTED, textAlign: "center", lineHeight: 20, marginBottom: 4 },
  input: { backgroundColor: GREEN_MIST, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, fontSize: 18, color: INK },
  primary: { alignItems: "center", backgroundColor: GREEN, borderRadius: 16, paddingVertical: 14, marginTop: 4 },
  primaryText: { fontSize: 18, color: "white" },
  cancelBtn: { alignItems: "center", paddingVertical: 8 },
  cancelText: { fontSize: 16, color: MUTED },
});
