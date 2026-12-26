// Story voice: Sarvam TTS through the backend proxy (/api/tts) with chunked playback,
// and a silent fallback to the device/browser voice (expo-speech -> speechSynthesis on web).
import { createAudioPlayer } from "expo-audio";
import * as Speech from "expo-speech";
import { DINDI_SERVER } from "./dindi";
import { languageInfo } from "./i18n";

const cache = new Map(); // "lang|text" -> [urls]
let current = null;
let lastMode = "none";

export function getTtsDebug() {
  return { lastMode, active: !!current, cacheSize: cache.size };
}

function emit(job) {
  if (job && !job.cancelled && job.onState) job.onState({ state: job.state, progress: job.progress, mode: job.mode, index: job.index, total: job.chunks.length || 1 });
}
function finish(job) {
  if (!job || job.cancelled) return;
  job.state = "ended";
  job.progress = 1;
  clearInterval(job.timer);
  emit(job);
  if (current === job) current = null;
  if (job.onEnd) job.onEnd();
}
function cleanup(job) {
  clearInterval(job.timer);
  try { if (job.player) { job.player.pause(); job.player.remove(); } } catch { /* ignore */ }
  try { Speech.stop(); } catch { /* ignore */ }
}

export function stopSpeaking() {
  const job = current;
  if (!job) return;
  job.cancelled = true;
  cleanup(job);
  current = null;
}
export function pauseSpeaking() {
  const job = current;
  if (!job) return;
  if (job.mode === "sarvam" && job.player) { job.player.pause(); job.state = "paused"; emit(job); }
  else if (job.mode === "speech") { try { Speech.pause(); } catch { /* ignore */ } job.state = "paused"; emit(job); }
}
export function resumeSpeaking() {
  const job = current;
  if (!job) return;
  if (job.mode === "sarvam" && job.player) { job.player.play(); job.state = "playing"; emit(job); }
  else if (job.mode === "speech") { try { Speech.resume(); } catch { /* ignore */ } job.state = "speaking"; emit(job); }
}

function fallbackSpeech(job, text, lang) {
  if (job.cancelled) return;
  lastMode = "speechSynthesis";
  job.mode = "speech";
  job.state = "speaking";
  job.progress = 0;
  emit(job);
  const bcp = languageInfo(lang).mayura || "en-IN";
  const seconds = Math.max(4, text.length / 13);
  const started = Date.now();
  job.timer = setInterval(() => {
    if (job.cancelled || job.state !== "speaking") return;
    job.progress = Math.min(0.98, (Date.now() - started) / 1000 / seconds);
    emit(job);
  }, 300);
  try {
    Speech.stop();
    Speech.speak(text, {
      language: bcp, rate: 0.95, volume: Math.max(0, Math.min(1, job.volume)),
      onDone: () => finish(job), onStopped: () => finish(job), onError: () => finish(job),
    });
  } catch {
    finish(job);
  }
}

function playChunk(job, text, lang) {
  if (job.cancelled) return;
  if (job.index >= job.chunks.length) { finish(job); return; }
  lastMode = "sarvam";
  job.mode = "sarvam";
  job.state = "playing";
  emit(job);
  try {
    if (!job.player) {
      job.player = createAudioPlayer({ uri: job.chunks[job.index] });
      job.sub = job.player.addListener("playbackStatusUpdate", (st) => {
        if (job.cancelled) return;
        if (st.didJustFinish) {
          job.index += 1;
          job.progress = Math.min(1, job.index / job.chunks.length);
          if (job.index < job.chunks.length) {
            job.player.replace({ uri: job.chunks[job.index] });
            job.player.play();
            emit(job);
          } else finish(job);
        } else if (st.duration > 0) {
          job.progress = Math.min(1, (job.index + Math.min(1, st.currentTime / st.duration)) / job.chunks.length);
          emit(job);
        }
      });
    } else {
      job.player.replace({ uri: job.chunks[job.index] });
    }
    job.player.volume = Math.max(0, Math.min(1, job.volume));
    job.player.play();
  } catch {
    fallbackSpeech(job, text, lang);
  }
}

export async function speak(text, lang, { volume = 0.8, onState, onProgress, onEnd } = {}) {
  stopSpeaking();
  const job = {
    state: "loading", chunks: [], index: 0, progress: 0, cancelled: false, mode: "none", player: null, timer: null, volume, onEnd,
    onState: (info) => { if (onState) onState(info); if (onProgress) onProgress(info.progress); },
  };
  current = job;
  emit(job);
  const key = lang + "|" + text;
  let chunks = cache.get(key);
  if (!chunks) {
    try {
      const base = DINDI_SERVER.replace(/\/$/, "");
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
      let res;
      try {
        res = await fetch(base + "/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }), signal: ctrl ? ctrl.signal : undefined });
      } finally {
        if (timer) clearTimeout(timer);
      }
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.ok && Array.isArray(data.chunks) && data.chunks.length) {
        chunks = data.chunks.map((c) => (c.url.startsWith("http") ? c.url : base + c.url));
        cache.set(key, chunks);
      }
    } catch {
      chunks = null;
    }
  }
  if (job.cancelled) return;
  if (chunks && chunks.length) { job.chunks = chunks; playChunk(job, text, lang); }
  else fallbackSpeech(job, text, lang);
}
