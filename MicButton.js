// Push-to-talk microphone button: records up to 30 seconds, uploads to the backend
// proxy (/api/stt -> Sarvam saaras:v4) and returns the transcript. Shows a clear
// message when the microphone permission is denied or the service is unavailable.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { RecordingPresets, requestRecordingPermissionsAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { DINDI_SERVER } from "./dindi";
import { tExtra } from "./i18n_extra";

const MAX_MS = 30000;

export default function MicButton({ lang, onResult, label, style, compact = false }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 250);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; try { if (recorder.getStatus().isRecording) recorder.stop().catch(() => {}); } catch { /* ignore */ } }, []);

  async function stopAndSend() {
    setBusy(true);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) { setStatus(tExtra(lang, "stories.voiceUnavailable")); setBusy(false); return; }
      const form = new FormData();
      form.append("lang", lang);
      form.append("file", { uri, name: "speech.m4a", type: "audio/mp4" });
      const res = await fetch(DINDI_SERVER.replace(/\/$/, "") + "/api/stt", { method: "POST", body: form });
      const data = await res.json().catch(() => null);
      if (!alive.current) return;
      if (res.ok && data && data.ok && data.transcript) { setStatus(""); if (onResult) onResult(String(data.transcript).trim()); }
      else setStatus(tExtra(lang, "stories.voiceUnavailable"));
    } catch {
      if (alive.current) setStatus(tExtra(lang, "stories.voiceUnavailable"));
    }
    if (alive.current) setBusy(false);
  }

  async function press() {
    if (busy) return;
    if (recState.isRecording) { stopAndSend(); return; }
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { setStatus(tExtra(lang, "stories.micDenied")); return; }
      await recorder.prepareToRecordAsync();
      recorder.record();
      setStatus(tExtra(lang, "stories.micListening"));
    } catch {
      setStatus(tExtra(lang, "stories.micDenied"));
    }
  }

  // stop automatically at 30 seconds
  useEffect(() => {
    if (recState.isRecording && recState.durationMillis >= MAX_MS) stopAndSend();
  }, [recState.durationMillis, recState.isRecording]);

  return (
    <View style={[{ alignItems: "center" }, style]}>
      <Pressable onPress={press} style={[styles.btn, recState.isRecording && styles.rec]} accessibilityLabel={label || tExtra(lang, "reg.voiceName")}>
        <Text style={[styles.icon, recState.isRecording && { color: "#fff" }]}>🎤</Text>
        {!compact && <Text style={[styles.label, recState.isRecording && { color: "#fff" }]}>{recState.isRecording ? tExtra(lang, "stories.micListening") : label || tExtra(lang, "reg.voiceName")}</Text>}
      </Pressable>
      {status ? <Text style={styles.status}>{status}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 2, borderColor: "#1E5B43", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#fff" },
  rec: { backgroundColor: "#A33A2B", borderColor: "#A33A2B" },
  icon: { fontSize: 20 },
  label: { fontSize: 15, fontWeight: "bold", color: "#1E5B43" },
  status: { fontSize: 12, color: "#5B6B62", marginTop: 4, textAlign: "center", maxWidth: 220 },
});
