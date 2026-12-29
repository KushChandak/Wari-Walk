// Client for the Wari Walk voice assistant (see ../wari-walk-server).
//
// The server does the Sarvam calls: Saaras (speech to text), Prism (safety
// check), Sarvam 105B (the answer) and Bulbul (the spoken reply).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { DINDI_SERVER, audioFormPart } from "./dindi";

const TRUSTED_KEY = "wari-walk/trusted";
const CHECKIN_KEY = "wari-walk/checkin";
const TIMEOUT_MS = 60000;

// --- trusted person (saved only on this phone) ---

export async function loadTrusted() {
  try {
    const raw = await AsyncStorage.getItem(TRUSTED_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved.name === "string" && typeof saved.phone === "string") {
        return { name: saved.name, phone: saved.phone };
      }
    }
  } catch (e) {
    // unreadable: ask again
  }
  return { name: "", phone: "" };
}

export async function saveTrusted(trusted) {
  await AsyncStorage.setItem(TRUSTED_KEY, JSON.stringify(trusted));
}

// --- daily mood check-in ---

export async function loadCheckin() {
  try {
    const raw = await AsyncStorage.getItem(CHECKIN_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved.date === "string") return saved;
    }
  } catch (e) {
    // ignore
  }
  return null;
}

export async function saveCheckin(date, mood) {
  await AsyncStorage.setItem(CHECKIN_KEY, JSON.stringify({ date, mood }));
}

// --- ask the assistant ---

// Sends a recorded clip (audioUri + audioMime) or typed text, and returns
// { transcript, reply, audioUrl, triage }.
export async function askAssistant({ deviceId, lang, audioUri, audioMime, text, history, context, trustedName, mood }) {
  const form = new FormData();
  form.append("deviceId", deviceId);
  form.append("lang", lang);
  if (text) form.append("text", text);
  if (history && history.length) form.append("history", JSON.stringify(history.slice(-6)));
  if (context) form.append("context", JSON.stringify(context));
  if (trustedName) form.append("trustedName", trustedName);
  if (mood) form.append("mood", mood);
  if (audioUri) {
    const mime = audioMime || "audio/mp4";
    const ext = mime.includes("webm") ? "webm" : mime.includes("wav") ? "wav" : mime.includes("3gpp") ? "3gp" : "m4a";
    if (Platform.OS === "web") {
      const blob = await (await fetch(audioUri)).blob();
      form.append("audio", blob, `voice.${ext}`);
    } else {
      form.append("audio", audioFormPart(audioUri, `voice.${ext}`, mime));
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(DINDI_SERVER + "/api/assistant/ask", {
      method: "POST",
      body: form,
      signal: controller.signal,
    });
    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      // response was not JSON
    }
    if (!res.ok || !data || data.ok === false) {
      const error = new Error((data && data.error) || `http_${res.status}`);
      error.status = res.status;
      error.code = data && data.error;
      throw error;
    }
    return data;
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error("timeout");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
