// Client for the Wari Walk Dindi server (see ../wari-walk-server).
//
// The server is hosted on PythonAnywhere. To point at another server, change
// DINDI_SERVER below or set EXPO_PUBLIC_DINDI_SERVER when building.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File } from "expo-file-system";
import { Platform } from "react-native";

export const DINDI_SERVER = (
  process.env.EXPO_PUBLIC_DINDI_SERVER || "https://jeeduel.pythonanywhere.com"
).replace(/\/+$/, "");

const KEY = "wari-walk/dindi";
const TIMEOUT_MS = 12000;
const UPLOAD_TIMEOUT_MS = 30000;

function configured() {
  return /^https?:\/\//.test(DINDI_SERVER);
}

async function request(path, options = {}) {
  if (!configured()) throw new Error("not_configured");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeout || TIMEOUT_MS);
  try {
    const res = await fetch(DINDI_SERVER + path, {
      method: options.method || "GET",
      headers: { "Content-Type": "application/json" },
      body: options.body,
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

// A random id for this phone, plus the name the user chose for the dindi
function randomId() {
  let s = "";
  for (let i = 0; i < 32; i++) s += "0123456789abcdef"[Math.floor(Math.random() * 16)];
  return s;
}

export async function loadIdentity() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved.deviceId === "string" && saved.deviceId.length >= 8) {
        return { deviceId: saved.deviceId, name: saved.name || "" };
      }
    }
  } catch (e) {
    // unreadable saved identity: make a new one
  }
  const identity = { deviceId: randomId(), name: "" };
  await saveIdentity(identity).catch(() => {});
  return identity;
}

export async function saveIdentity(identity) {
  await AsyncStorage.setItem(KEY, JSON.stringify(identity));
}

export function syncDindi({ deviceId, name, km }) {
  return request("/api/dindi/sync", {
    method: "POST",
    body: JSON.stringify({ deviceId, name, km }),
  });
}

export function createInvite({ deviceId, name, km }) {
  return request("/api/dindi/invite", {
    method: "POST",
    body: JSON.stringify({ deviceId, name, km }),
  });
}

export function lookupInvite(code) {
  return request(`/api/dindi/invite/${encodeURIComponent(code)}`);
}

export function joinDindi({ code, deviceId, name, km }) {
  return request("/api/dindi/join", {
    method: "POST",
    body: JSON.stringify({ code, deviceId, name, km }),
  });
}

// Find the invite code in wariwalk://join/<code> or https://host/join/<code>
export function parseJoinCode(url) {
  if (typeof url !== "string") return null;
  const match = url.match(/\/join\/([A-Za-z0-9]{4,16})/);
  return match ? match[1].toUpperCase() : null;
}

// --- on-demand story dubbing (Sarvam Dubbing on the server) ---

export function requestStoryDub(storyId, lang) {
  return request("/api/stories/dub", {
    method: "POST",
    body: JSON.stringify({ storyId, lang }),
  });
}

export function getStoryDub(storyId, lang) {
  return request(`/api/stories/dub?storyId=${encodeURIComponent(storyId)}&lang=${encodeURIComponent(lang)}`);
}

// --- voice cheers ---

export function getCheers(deviceId) {
  return request(`/api/dindi/cheers?deviceId=${encodeURIComponent(deviceId)}`);
}

export function markCheerHeard(id, deviceId) {
  return request(`/api/dindi/cheer/${id}/heard`, {
    method: "POST",
    body: JSON.stringify({ deviceId }),
  });
}

// A recorded file as a multipart part for Expo's fetch (the global fetch on
// SDK 59). Expo's fetch reads native file parts through bytes(); the old
// React Native { uri, name, type } shape throws "Unsupported FormDataPart
// implementation" before anything is uploaded.
export function audioFormPart(uri, name, mime) {
  const file = new File(uri);
  return { name, type: mime, bytes: () => file.bytes() };
}

// Upload a recorded voice cheer. `uri` is a file:// path on Android and a
// blob: URL on web; `mime` is audio/mp4 on Android and audio/webm on web.
export async function sendCheer({ fromId, toId, uri, mime }) {
  if (!configured()) throw new Error("not_configured");
  const form = new FormData();
  form.append("fromId", fromId);
  form.append("toId", toId);
  const ext = mime.includes("webm") ? "webm" : mime.includes("3gpp") ? "3gp" : "m4a";
  if (Platform.OS === "web") {
    const blob = await (await fetch(uri)).blob();
    form.append("audio", blob, `cheer.${ext}`);
  } else {
    form.append("audio", audioFormPart(uri, `cheer.${ext}`, mime));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
  try {
    const res = await fetch(DINDI_SERVER + "/api/dindi/cheer", {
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
