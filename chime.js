// Soft, short completion chime. On web it is made with the Web Audio API (no audio
// files); on native it plays a tiny generated wav (assets/wari/chime.wav, 48 KB).
// Respects Settings volume; never plays when the effective volume is 0.
import { createAudioPlayer } from "expo-audio";

const CHIME_WAV = require("./assets/wari/chime.wav");
let audioCtx = null;
let nativePlayer = null;
let chimeCount = 0;

export function getChimeCount() {
  return chimeCount;
}

export function playChime(settings) {
  const master = Math.max(0, Math.min(100, Number(settings?.masterVolume ?? 80))) / 100;
  const sfx = Math.max(0, Math.min(100, Number(settings?.sfxVolume ?? 70))) / 100;
  const vol = master * sfx;
  chimeCount += 1;
  const detail = { volume: vol, count: chimeCount };
  try {
    if (typeof window !== "undefined" && window.dispatchEvent) window.dispatchEvent(new CustomEvent("wari:chime", { detail }));
  } catch { /* ignore */ }
  if (vol <= 0) return false;
  try {
    const AC = typeof window !== "undefined" ? window.AudioContext || window.webkitAudioContext : null;
    if (!AC) {
      try {
        if (!nativePlayer) nativePlayer = createAudioPlayer(CHIME_WAV);
        nativePlayer.volume = Math.max(0, Math.min(1, vol * 0.6));
        nativePlayer.seekTo(0);
        nativePlayer.play();
        return true;
      } catch {
        return false;
      }
    }
    audioCtx = audioCtx || new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const now = audioCtx.currentTime;
    const masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.16 * vol;
    masterGain.connect(audioCtx.destination);
    const notes = [[523.25, 0.0], [659.25, 0.16], [783.99, 0.32], [1046.5, 0.5]];
    for (const [freq, offset] of notes) {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.exponentialRampToValueAtTime(0.9, now + offset + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.9);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.95);
    }
    return true;
  } catch {
    return false;
  }
}
