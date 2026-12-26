// App state for Wari Walk: profile, settings, active yatra and past yatras.
// Persisted as one JSON document in AsyncStorage under "wari-walk/app".
import AsyncStorage from "@react-native-async-storage/async-storage";
import { PILGRIMAGES, PILGRIMAGE_IDS } from "./pilgrimages";
import { isLanguage } from "./i18n";

export const APP_KEY = "wari-walk/app";
export const TEXT_SIZES = { small: 0.9, normal: 1, large: 1.15, xl: 1.3 };
export const SEASONS = ["summer", "monsoon", "autumn", "winter"];
export const DEFAULT_SETTINGS = {
  masterVolume: 80, voiceVolume: 80, sfxVolume: 70, followTime: true, followSeason: true,
  manualSeason: "summer", reduceMotion: false, wind: true, textSize: "normal", autoRead: false,
};

export function freshState() {
  return {
    version: 1, registrationDone: false,
    profile: { name: "", gender: "female", lang: "mr" },
    settings: { ...DEFAULT_SETTINGS },
    active: null, history: [], carry: { steps: 0, km: 0 },
  };
}

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round2 = (n) => Math.round(n * 100) / 100;

export function sanitizeState(raw) {
  const s = freshState();
  if (!raw || typeof raw !== "object") return s;
  s.registrationDone = !!raw.registrationDone;
  const p = raw.profile && typeof raw.profile === "object" ? raw.profile : {};
  s.profile.name = typeof p.name === "string" ? p.name.trim().slice(0, 60) : "";
  s.profile.gender = p.gender === "male" ? "male" : "female";
  s.profile.lang = isLanguage(p.lang) ? p.lang : "mr";
  const st = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
  const d = DEFAULT_SETTINGS;
  s.settings.masterVolume = clamp(num(st.masterVolume, d.masterVolume), 0, 100);
  s.settings.voiceVolume = clamp(num(st.voiceVolume, d.voiceVolume), 0, 100);
  s.settings.sfxVolume = clamp(num(st.sfxVolume, d.sfxVolume), 0, 100);
  s.settings.followTime = st.followTime === undefined ? d.followTime : !!st.followTime;
  s.settings.followSeason = st.followSeason === undefined ? d.followSeason : !!st.followSeason;
  s.settings.manualSeason = SEASONS.includes(st.manualSeason) ? st.manualSeason : d.manualSeason;
  s.settings.reduceMotion = !!st.reduceMotion;
  s.settings.wind = st.wind === undefined ? d.wind : !!st.wind;
  s.settings.textSize = TEXT_SIZES[st.textSize] ? st.textSize : d.textSize;
  s.settings.autoRead = !!st.autoRead;
  const carry = raw.carry && typeof raw.carry === "object" ? raw.carry : {};
  s.carry = { steps: Math.floor(num(carry.steps, 0)), km: round2(num(carry.km, 0)) };
  if (raw.active && typeof raw.active === "object" && PILGRIMAGES[raw.active.yatraId]) {
    const y = PILGRIMAGES[raw.active.yatraId];
    const steps = Math.floor(num(raw.active.steps, 0));
    const km = clamp(round2(num(raw.active.km, steps * y.kmPerStep)), 0, y.endKm);
    const reachedEnd = km >= y.endKm || !!raw.active.reachedEnd;
    s.active = { yatraId: y.id, steps, km: reachedEnd ? y.endKm : km, startedAt: num(raw.active.startedAt, Date.now()), reachedEnd, chimed: !!raw.active.chimed };
  }
  if (Array.isArray(raw.history)) {
    for (const e of raw.history) {
      if (!e || !PILGRIMAGES[e.yatraId]) continue;
      const y = PILGRIMAGES[e.yatraId];
      const steps = Math.floor(num(e.steps, 0));
      const km = clamp(round2(num(e.km, steps * y.kmPerStep)), 0, y.endKm);
      const legacy = e.legacy === true;
      const completed = e.status === "completed" && (km >= y.endKm || legacy);
      s.history.push({
        id: typeof e.id === "string" && e.id ? e.id : "h" + Math.random().toString(36).slice(2, 10),
        yatraId: y.id, steps, km: legacy ? km : completed ? y.endKm : km,
        status: completed ? "completed" : "ended-early", legacy,
        startedAt: num(e.startedAt, 0), endedAt: num(e.endedAt, 0),
      });
    }
  }
  return s;
}

// Migrate the old Wari Walk storage (setup + per-yatra step totals) so nothing is lost.
export async function migrateLegacy() {
  const out = {};
  try {
    const rawSetup = await AsyncStorage.getItem("wari-walk/setup");
    const setup = rawSetup ? JSON.parse(rawSetup) : null;
    if (setup && typeof setup === "object") {
      if (isLanguage(setup.lang)) out.profile = { name: "", gender: "female", lang: setup.lang };
      const saved = PILGRIMAGES[setup.pilgrimage] ? setup.pilgrimage : "pandharpur";
      const stepsOf = async (id) => {
        const raw = await AsyncStorage.getItem(id === "pandharpur" ? "wari-walk/steps" : `wari-walk/steps/${id}`);
        try { return Math.floor(num(JSON.parse(raw || "{}").totalSteps, 0)); } catch { return 0; }
      };
      for (const id of PILGRIMAGE_IDS) {
        const steps = await stepsOf(id);
        if (steps <= 0) continue;
        const y = PILGRIMAGES[id];
        const km = Math.min(y.endKm, round2(steps * y.kmPerStep));
        if (id === saved && !out.active) {
          out.active = { yatraId: id, steps, km, startedAt: Date.now(), reachedEnd: km >= y.endKm, chimed: true };
        } else {
          out.history = [...(out.history || []), { id: "legacy-" + id, yatraId: id, steps, km, status: km >= y.endKm ? "completed" : "ended-early", startedAt: 0, endedAt: 0 }];
        }
      }
    }
  } catch {
    // ignore broken legacy data
  }
  return out;
}

export async function loadAppState() {
  try {
    const raw = await AsyncStorage.getItem(APP_KEY);
    if (raw) {
      try { return { state: sanitizeState(JSON.parse(raw)), recovered: false }; }
      catch {
        AsyncStorage.setItem(APP_KEY + "/corrupt/" + Date.now(), raw).catch(() => {});
        return { state: freshState(), recovered: true };
      }
    }
  } catch {
    // ignore
  }
  return { state: sanitizeState(await migrateLegacy()), recovered: false };
}

export function totals(state) {
  let steps = state.carry.steps, km = state.carry.km;
  for (const h of state.history) { steps += h.steps; km += h.km; }
  if (state.active) { steps += state.active.steps; km += state.active.km; }
  return { steps, km: round2(km) };
}
export function completedRuns(state) { return state.history.filter((h) => h.status === "completed"); }
export function isLocked(state, yatraId) { return !!state.active && state.active.yatraId !== yatraId; }
export function bestKm(state, yatraId) {
  let km = 0;
  if (state.active && state.active.yatraId === yatraId) km = Math.max(km, state.active.km);
  for (const h of state.history) if (h.yatraId === yatraId) km = Math.max(km, h.km);
  return km;
}
export function lastRun(state, yatraId) {
  for (let i = state.history.length - 1; i >= 0; i--) if (state.history[i].yatraId === yatraId) return state.history[i];
  return null;
}

export function createAppStore(initial) {
  let state = initial;
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) fn(state); };
  const persist = () => AsyncStorage.setItem(APP_KEY, JSON.stringify(state)).catch(() => {});
  const commit = (next, save = true) => { state = next; if (save) persist(); emit(); };

  return {
    getState: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    completeRegistration({ name, gender, lang }) {
      commit({ ...state, registrationDone: true, profile: { name: String(name || "").trim().slice(0, 60), gender: gender === "male" ? "male" : "female", lang: isLanguage(lang) ? lang : state.profile.lang } });
    },
    updateProfile({ name, gender }) {
      commit({ ...state, profile: { ...state.profile, name: typeof name === "string" && name.trim() ? name.trim().slice(0, 60) : state.profile.name, gender: gender === "male" || gender === "female" ? gender : state.profile.gender } });
    },
    setLang(lang) { if (isLanguage(lang)) commit({ ...state, profile: { ...state.profile, lang } }); },
    setSetting(key, value, silent = false) {
      if (!(key in DEFAULT_SETTINGS)) return;
      state = { ...state, settings: { ...state.settings, [key]: value } };
      persist();
      if (!silent) emit();
    },
    startYatra(yatraId) {
      if (state.active) return { ok: false, reason: "active" };
      if (!PILGRIMAGES[yatraId]) return { ok: false, reason: "unknown" };
      commit({ ...state, active: { yatraId, steps: 0, km: 0, startedAt: Date.now(), reachedEnd: false, chimed: false } });
      return { ok: true };
    },
    addSteps(n) {
      if (!state.active) return { ok: false, reason: "no-active" };
      const y = PILGRIMAGES[state.active.yatraId];
      const add = Math.max(0, Math.floor(Number(n) || 0));
      const steps = state.active.steps + add;
      let km = Math.min(y.endKm, round2(steps * y.kmPerStep));
      let justCompleted = false;
      let reachedEnd = state.active.reachedEnd;
      if (km >= y.endKm && !reachedEnd) { reachedEnd = true; km = y.endKm; justCompleted = true; }
      commit({ ...state, active: { ...state.active, steps, km, reachedEnd } });
      return { ok: true, justCompleted, reachedEnd };
    },
    markChimed() {
      if (state.active && !state.active.chimed) { state = { ...state, active: { ...state.active, chimed: true } }; persist(); }
    },
    endYatra() {
      if (!state.active) return { ok: false, reason: "no-active" };
      const y = PILGRIMAGES[state.active.yatraId];
      const status = state.active.reachedEnd ? "completed" : "ended-early";
      const entry = { id: "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), yatraId: y.id, steps: state.active.steps, km: status === "completed" ? y.endKm : state.active.km, status, startedAt: state.active.startedAt, endedAt: Date.now() };
      commit({ ...state, active: null, history: [...state.history, entry] });
      return { ok: true, entry };
    },
    resetProgress() { commit({ ...state, active: null, history: [], carry: { steps: 0, km: 0 } }); },
    resetAll() { commit(freshState()); },
  };
}
