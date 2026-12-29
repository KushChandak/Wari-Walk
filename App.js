// Wari Walk — main app: registration, yatra flow, map, stories, Dindi, profile, settings.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppState, BackHandler, Image, Linking, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Asset } from "expo-asset";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { PILGRIMAGES, PILGRIMAGE_IDS } from "./pilgrimages";
import { MAP_YATRAS } from "./mapYatras";
import { useDailySteps } from "./useDailySteps";
import DindiScreen from "./DindiScreen";
import AssistantScreen from "./AssistantScreen";
import AssistantOrb from "./AssistantOrb";
import { loadCheckin, loadTrusted, saveCheckin, saveTrusted } from "./assistant";
import RegisterScreen from "./RegisterScreen";
import ProfileScreen from "./ProfileScreen";
import SettingsScreen from "./SettingsScreen";
import IllustratedMap from "./IllustratedMap";
import { createAppStore, loadAppState, totals, completedRuns, isLocked, bestKm, TEXT_SIZES } from "./appState";
import { getStoryDub, parseJoinCode, requestStoryDub } from "./dindi";
import { LANGUAGES, languageInfo, localizeDigits, makeT } from "./i18n";
import { tExtra, tr, stopName } from "./i18n_extra";
import { getTimeState, getTimeStateAt, phaseAtHour } from "./mapEnv";
import { walkerPoint } from "./mapGeometry";
import { playChime, getChimeCount } from "./chime";
import { speak, stopSpeaking, pauseSpeaking, resumeSpeaking, getTtsDebug } from "./tts";
import { chapterTitle, chapterText } from "./charDhamStories";
import { validateYatra } from "./mapValidator";

const GREEN = "#1E5B43", SAFFRON = "#FFB347", INK = "#1F2A24";
const HEARD_KEY = "wari-walk/heard";
const isWeb = Platform.OS === "web";

function localDateString(date = new Date()) {
  const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, "0"), d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function daysSince(startDate, todayStr) {
  if (!startDate) return 1;
  const [sy, sm, sd] = startDate.split("-").map(Number), [ty, tm, td] = todayStr.split("-").map(Number);
  return Math.max(1, Math.round((new Date(ty, tm - 1, td) - new Date(sy, sm - 1, sd)) / 86400000) + 1);
}
function audioSource(moduleId) {
  const asset = Asset.fromModule(moduleId);
  return { uri: asset.localUri ?? asset.uri, assetId: moduleId };
}

export default function App() {
  const [booted, setBooted] = useState(false);
  const storeRef = useRef(null);
  const [app, setApp] = useState(null);
  const [stack, setStack] = useState([]);
  const [tab, setTab] = useState(0);
  const [card, setCard] = useState(null);
  const [storyIndex, setStoryIndex] = useState(0);
  const [heard, setHeard] = useState([]);
  const [langMenu, setLangMenu] = useState(false);
  const [yatraMenu, setYatraMenu] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [recapVisible, setRecapVisible] = useState(false);
  const [justCompleted, setJustCompleted] = useState(false);
  const [dindiNotify, setDindiNotify] = useState(false);
  const [joinCode, setJoinCode] = useState(null);
  const [dub, setDub] = useState(null);
  const [ttsState, setTtsState] = useState({ state: "idle", progress: 0 });
  const [walking, setWalking] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [today, setToday] = useState(localDateString());
  const [toast, setToast] = useState("");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantMood, setAssistantMood] = useState(null);
  const [checkin, setCheckin] = useState(false);
  const [mood, setMood] = useState(null);
  const [trusted, setTrusted] = useState({ name: "", phone: "" });
  const [checkinLoaded, setCheckinLoaded] = useState(false);
  const mapRef = useRef(null);
  const player = useAudioPlayer(null);
  const audioStatus = useAudioPlayerStatus(player);
  const { width, height } = useWindowDimensions();
  const scroll = useRef(null);
  const loadedStory = useRef(null);
  const currentStoryId = useRef(null);
  const dubCache = useRef({});
  const dubTimer = useRef(null);
  const dubAlive = useRef(true);
  const wasCompleted = useRef(false);
  const prevKm = useRef(0);
  const prevYatra = useRef(null);
  const lastSynced = useRef(null);
  const toastTimer = useRef(null);
  const checkinDate = useRef(null);
  const checkinLoadedRef = useRef(false);
  const pendingCheckin = useRef(false);
  const registeredRef = useRef(false);
  registeredRef.current = !!(app && app.registrationDone);
  const assistantOpenRef = useRef(false);
  assistantOpenRef.current = assistantOpen;

  // ---------- boot: load persisted state ----------
  useEffect(() => {
    let alive = true;
    loadAppState().then(({ state }) => {
      if (!alive) return;
      const store = createAppStore(state);
      storeRef.current = store;
      setApp(store.getState());
      store.subscribe((s) => setApp(s));
      setBooted(true);
    });
    return () => { alive = false; };
  }, []);

  const active = app?.active || null;
  const activeId = active ? active.yatraId : null;
  const lang = app?.profile.lang || "mr";
  const T = useMemo(() => makeT(lang), [lang]);
  const X = (k, vars) => tExtra(lang, k, vars);
  const settings = app?.settings || {};
  const scale = TEXT_SIZES[settings.textSize] || 1;
  const yatra = activeId ? PILGRIMAGES[activeId] : null;
  const STOPS = yatra ? yatra.stops : [];
  const STORIES = yatra ? yatra.stories : [];
  const END = yatra ? yatra.endKm : 0;
  const KM_PER_STEP = yatra ? yatra.kmPerStep : 0.0007;
  const km = active ? active.km : 0;
  const stepsKey = activeId === "pandharpur" ? "wari-walk/steps" : activeId ? `wari-walk/steps/${activeId}` : "wari-walk/steps/idle";
  const heardKey = activeId === "pandharpur" ? HEARD_KEY : activeId ? `wari-walk/heard/${activeId}` : "wari-walk/heard/idle";
  const heardKeyRef = useRef(heardKey);
  heardKeyRef.current = heardKey;
  const { steps, totalSteps, status: stepStatus, canAskAgain, retry: retrySteps, reset: resetSteps } = useDailySteps(booted && !!app?.registrationDone, stepsKey);
  const todaySteps = steps || (active ? active.steps : 0);
  const todayKm = todaySteps * (active ? KM_PER_STEP : 0.0007);
  const timeState = getTimeState(new Date(now), settings.followTime);

  // ---------- effects ----------
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") {
        setToday(localDateString());
        maybeCheckin(false);
      }
    });
    return () => sub.remove();
  }, []);

  // Load the trusted person and today's check-in from this phone
  useEffect(() => {
    loadTrusted().then((t) => { if (t.name) setTrusted(t); }).catch(() => {});
    loadCheckin().then((c) => {
      if (c) {
        checkinDate.current = c.date;
        if (c.date === localDateString()) setMood(c.mood);
      }
    }).catch(() => {}).finally(() => {
      checkinLoadedRef.current = true;
      setCheckinLoaded(true);
    });
  }, []);

  // After 7 pm, ask how the day was (once a day)
  useEffect(() => {
    if (booted && app?.registrationDone && checkinLoaded) maybeCheckin(false);
  }, [booted, app?.registrationDone, checkinLoaded]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const handle = (url) => { const code = parseJoinCode(url); if (code) setJoinCode(code); };
    Linking.getInitialURL().then((url) => { if (url) handle(url); }).catch(() => {});
    const sub = Linking.addEventListener("url", (event) => handle(event.url));
    return () => sub.remove();
  }, []);
  useEffect(() => { if (joinCode && booted && app?.registrationDone) setTab(2); }, [joinCode, booted, app?.registrationDone]);
  useEffect(() => { setAudioModeAsync({ playsInSilentMode: true }).catch(() => {}); }, []);
  useEffect(() => {
    dubAlive.current = true;
    return () => { dubAlive.current = false; if (dubTimer.current) clearTimeout(dubTimer.current); };
  }, []);

  // load heard stamps for the active yatra
  useEffect(() => {
    if (!booted || !activeId) { setHeard([]); return undefined; }
    let alive = true;
    setHeard([]);
    AsyncStorage.getItem(heardKey).then((raw) => { if (alive) setHeard(raw ? JSON.parse(raw) : []); }).catch(() => {});
    return () => { alive = false; };
  }, [heardKey, booted, activeId]);

  // sync pedometer steps into the active yatra (delta only, once the step store has loaded)
  useEffect(() => { lastSynced.current = null; }, [activeId]);
  useEffect(() => {
    if (!booted || !activeId || !storeRef.current || stepStatus === "checking") return;
    if (lastSynced.current === null) { lastSynced.current = totalSteps; return; }
    const delta = totalSteps - lastSynced.current;
    if (delta > 0) { lastSynced.current = totalSteps; storeRef.current.addSteps(delta); }
    else if (delta < 0) lastSynced.current = totalSteps;
  }, [totalSteps, stepStatus, activeId, booted]);

  // completion chime + banner
  useEffect(() => {
    if (!active || !storeRef.current) return;
    if (active.reachedEnd && !active.chimed) {
      storeRef.current.markChimed();
      playChime(settings);
    }
  }, [active?.reachedEnd, active?.chimed]);

  // reached a new stop -> open its stories; reaching the end -> completion
  useEffect(() => {
    if (!booted || !activeId) { prevYatra.current = null; prevKm.current = 0; wasCompleted.current = false; return; }
    if (prevYatra.current !== activeId) {
      prevYatra.current = activeId; prevKm.current = km; wasCompleted.current = km >= END;
      if (km >= END) { setJustCompleted(true); setDindiNotify(true); }
      return;
    }
    const reached = STOPS.findIndex((s) => s.km > prevKm.current && s.km <= km);
    prevKm.current = km;
    if (reached >= 0) { setWalking(false); openStop(reached); pendingCheckin.current = true; }
    if (km >= END && !wasCompleted.current) { wasCompleted.current = true; setJustCompleted(true); setDindiNotify(true); }
    if (km < END) wasCompleted.current = false;
  }, [km, activeId, booted]);

  useEffect(() => { if (justCompleted && card === null) { setRecapVisible(true); setJustCompleted(false); } }, [justCompleted, card]);
  useEffect(() => { if (tab === 2 && dindiNotify) setDindiNotify(false); }, [tab, dindiNotify]);

  // demo walk: add steps a little at a time until the next stop
  const next = STOPS.findIndex((s) => s.km > km);
  useEffect(() => {
    if (!walking || next < 0 || !storeRef.current) return undefined;
    const goal = STOPS[next].km;
    const timer = setInterval(() => {
      const st = storeRef.current.getState();
      if (!st.active || st.active.km >= goal) { setWalking(false); return; }
      storeRef.current.addSteps(Math.max(1, Math.round(0.2 / KM_PER_STEP)));
    }, 60);
    return () => clearInterval(timer);
  }, [walking, next]);

  // ---------- navigation (stack + browser/hardware back) ----------
  function go(screen, param) {
    setStack((st) => [...st, { screen, param }]);
    if (isWeb && typeof window !== "undefined") { try { window.history.pushState({ wari: stack.length + 1 }, ""); } catch { /* ignore */ } }
  }
  function goBack() {
    if (stack.length === 0) return;
    if (isWeb && typeof window !== "undefined") { try { window.history.back(); return; } catch { /* ignore */ } }
    setStack((st) => st.slice(0, -1));
  }
  function goHome() { setStack([]); }
  useEffect(() => {
    if (!isWeb || typeof window === "undefined") return undefined;
    const onPop = () => setStack((st) => st.slice(0, Math.max(0, st.length - 1)));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (stack.length > 0) { goBack(); return true; }
      if (card !== null) { closeCard(); return true; }
      if (tab !== 0) { setTab(0); return true; }
      return false;
    });
    return () => sub.remove();
  }, [stack, card, tab]);

  // ---------- helpers ----------
  function showToast(text) {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  }
  function maybeCheckin(force) {
    if (!registeredRef.current || !checkinLoadedRef.current) return;
    if (checkinDate.current === localDateString()) return;
    if (!force && assistantOpenRef.current) return;
    if (!force && new Date().getHours() < 19) return;
    setCheckin(true);
  }
  function chooseMood(m) {
    const date = localDateString();
    checkinDate.current = date;
    setMood(m);
    saveCheckin(date, m).catch(() => {});
    setCheckin(false);
    setAssistantMood(m);
    setAssistantOpen(true);
  }
  function openAssistant() {
    setAssistantMood(null);
    setAssistantOpen(true);
  }
  function handleSaveTrusted(t) {
    setTrusted(t);
    saveTrusted(t).catch(() => {});
  }
  function markHeard(id) {
    setHeard((old) => {
      if (old.includes(id)) return old;
      const nextH = [...old, id];
      AsyncStorage.setItem(heardKeyRef.current, JSON.stringify(nextH)).catch(() => {});
      return nextH;
    });
  }
  function stopDubPolling() { if (dubTimer.current) { clearTimeout(dubTimer.current); dubTimer.current = null; } }
  function playDubUrl(url) { player.replace({ uri: url }); player.play(); }
  function playMarathi(story) { loadedStory.current = story.id; player.replace(audioSource(story.audio)); player.play(); }
  function pollDub(story, dubLang, key) {
    stopDubPolling();
    dubTimer.current = setTimeout(async () => {
      if (!dubAlive.current || currentStoryId.current !== story.id) return;
      try {
        const res = await getStoryDub(story.id, dubLang);
        if (!dubAlive.current || currentStoryId.current !== story.id) return;
        if (res.status === "done") {
          dubCache.current[key] = { url: res.url, text: res.text };
          setDub({ storyId: story.id, lang: dubLang, status: "done", progress: 100, url: res.url, text: res.text });
          loadedStory.current = story.id; playDubUrl(res.url);
        } else if (res.status === "failed") setDub({ storyId: story.id, lang: dubLang, status: "failed", error: res.error });
        else { setDub((old) => (old && old.storyId === story.id ? { ...old, progress: res.progress || 0 } : old)); pollDub(story, dubLang, key); }
      } catch (e) {
        if (!dubAlive.current || currentStoryId.current !== story.id) return;
        setDub({ storyId: story.id, lang: dubLang, status: "failed", error: e.code || e.message });
      }
    }, 4000);
  }
  function startDub(story, dubLang) {
    stopDubPolling();
    const key = `${story.id}|${dubLang}`, cached = dubCache.current[key];
    if (cached) { setDub({ storyId: story.id, lang: dubLang, status: "done", progress: 100, url: cached.url, text: cached.text }); loadedStory.current = story.id; playDubUrl(cached.url); return; }
    setDub({ storyId: story.id, lang: dubLang, status: "processing", progress: 0 });
    loadedStory.current = null;
    requestStoryDub(story.id, dubLang).then((res) => {
      if (!dubAlive.current || currentStoryId.current !== story.id) return;
      if (res.status === "done") { dubCache.current[key] = { url: res.url, text: res.text }; setDub({ storyId: story.id, lang: dubLang, status: "done", progress: 100, url: res.url, text: res.text }); loadedStory.current = story.id; playDubUrl(res.url); }
      else pollDub(story, dubLang, key);
    }).catch((e) => { if (dubAlive.current && currentStoryId.current === story.id) setDub({ storyId: story.id, lang: dubLang, status: "failed", error: e.code || e.message }); });
  }
  function startTts(story) {
    const vol = (settings.masterVolume / 100) * (settings.voiceVolume / 100);
    const text = chapterText(story, lang).paragraphs.join("\n\n");
    setTtsState({ state: "loading", progress: 0 });
    speak(text, lang, { volume: vol, onState: (info) => setTtsState({ state: info.state, progress: info.progress }) });
  }
  function openStop(i) {
    stopDubPolling(); stopSpeaking(); currentStoryId.current = null; setDub(null); setStoryIndex(0); setCard(i); setTtsState({ state: "idle", progress: 0 });
    const first = STORIES[i]?.[0];
    if (first && first.tts && settings.autoRead) setTimeout(() => { if (currentStoryId.current === null) { currentStoryId.current = first.id; startTts(first); } }, 250);
  }
  function closeCard() {
    stopDubPolling(); stopSpeaking(); currentStoryId.current = null; player.pause(); loadedStory.current = null; setCard(null); setDub(null); setTtsState({ state: "idle", progress: 0 });
    if (pendingCheckin.current) {
      pendingCheckin.current = false;
      maybeCheckin(true);
    }
  }
  function playStory(stopIdx, idx) {
    const story = STORIES[stopIdx][idx];
    setStoryIndex(idx);
    if (story.tts) {
      stopDubPolling(); player.pause(); loadedStory.current = null; currentStoryId.current = story.id; setDub(null);
      startTts(story);
      return;
    }
    currentStoryId.current = story.id;
    if (lang === "mr") { stopDubPolling(); setDub(null); playMarathi(story); return; }
    startDub(story, lang);
  }
  function toggleTts(story) {
    if (ttsState.state === "paused") { resumeSpeaking(); return; }
    if (ttsState.state === "playing" || ttsState.state === "speaking" || ttsState.state === "loading") { pauseSpeaking(); return; }
    currentStoryId.current = story.id;
    startTts(story);
  }
  function togglePlay() {
    if (card === null || card === "about") return;
    const story = STORIES[card][storyIndex];
    if (story.tts) { toggleTts(story); return; }
    if (lang !== "mr") {
      if (!dub || dub.storyId !== story.id) { currentStoryId.current = story.id; startDub(story, lang); return; }
      if (dub.status === "processing") return;
      if (dub.status === "failed") {
        if (audioStatus?.playing) { player.pause(); return; }
        if (loadedStory.current !== story.id) { playMarathi(story); return; }
        if (audioStatus?.didJustFinish || (audioStatus?.duration > 0 && audioStatus.currentTime >= audioStatus.duration - 0.2)) player.seekTo(0);
        player.play(); return;
      }
      if (audioStatus?.playing) { player.pause(); return; }
      if (loadedStory.current !== story.id) { loadedStory.current = story.id; playDubUrl(dub.url); return; }
      if (audioStatus?.didJustFinish || (audioStatus?.duration > 0 && audioStatus.currentTime >= audioStatus.duration - 0.2)) player.seekTo(0);
      player.play(); return;
    }
    if (audioStatus?.playing) { player.pause(); return; }
    if (loadedStory.current !== story.id) { playMarathi(story); return; }
    if (audioStatus?.didJustFinish || (audioStatus?.duration > 0 && audioStatus.currentTime >= audioStatus.duration - 0.2)) player.seekTo(0);
    player.play();
  }
  function dubErrorText(code) {
    if (code === "budget_exceeded") return T("stories.dubLimit");
    if (code === "dubbing_not_configured") return T("stories.dubNotConfigured");
    if (code === "timeout" || code === "not_configured") return T("stories.dubServerError");
    return T("stories.dubFailed");
  }
  useEffect(() => {
    if (!audioStatus?.didJustFinish) return;
    if (card === null || card === "about") return;
    const story = STORIES[card]?.[storyIndex];
    if (story && !story.tts) markHeard(story.id);
  }, [audioStatus?.didJustFinish]);

  // ---------- yatra actions ----------
  function beginYatra(id, fromIdle) {
    stopDubPolling(); stopSpeaking(); player.pause(); loadedStory.current = null; currentStoryId.current = null;
    const res = storeRef.current.startYatra(id);
    if (!res.ok) { showToast(X("yatras.alreadyActive")); return; }
    lastSynced.current = 0;
    if (fromIdle) resetSteps(); // only clear the idle step key; a yatra's own key is kept
    setHeard([]); setTab(0); setCard(null); setRecapVisible(false); setJustCompleted(false); setDindiNotify(false); wasCompleted.current = false; prevYatra.current = null; prevKm.current = 0;
    goHome();
  }
  function switchYatra(id) {
    setYatraMenu(false);
    const st = storeRef.current.getState();
    if (st.active && st.active.yatraId === id) return;
    if (!st.active) { beginYatra(id, true); return; }
    setConfirm({
      testid: "switch-modal", title: X("yatras.switchTitle"), text: X("yatras.switchText"), confirmLabel: X("yatras.switchConfirm"), cancelLabel: X("yatras.cancel"),
      onConfirm: () => {
        stopDubPolling(); stopSpeaking(); player.pause(); loadedStory.current = null; currentStoryId.current = null;
        storeRef.current.endYatra();
        beginYatra(id, false);
      },
    });
  }
  function askEnd() {
    setConfirm({
      testid: "end-modal", title: X("end.title"), text: X("end.text"), confirmLabel: X("end.confirm"), cancelLabel: X("end.cancel"),
      onConfirm: () => {
        stopDubPolling(); stopSpeaking(); player.pause(); loadedStory.current = null; currentStoryId.current = null;
        storeRef.current.endYatra();
        setCard(null); setDub(null); setTab(0); setWalking(false); setRecapVisible(false); setJustCompleted(false); setDindiNotify(false);
      },
    });
  }
  function askReset() {
    setConfirm({
      testid: "reset-modal-1", title: X("settings.resetConfirm1"), text: X("settings.resetConfirm1Text"), confirmLabel: X("settings.resetYes"), cancelLabel: X("settings.resetNo"), danger: true,
      onConfirm: () => setConfirm({
        testid: "reset-modal-2", title: X("settings.resetConfirm2"), text: "", confirmLabel: X("settings.resetYes"), cancelLabel: X("settings.resetNo"), danger: true,
        onConfirm: () => {
          stopDubPolling(); stopSpeaking(); player.pause();
          storeRef.current.resetProgress(); resetSteps(); setHeard([]); AsyncStorage.removeItem(heardKeyRef.current).catch(() => {});
          setCard(null); setDub(null); setTab(0); setRecapVisible(false); setJustCompleted(false); setDindiNotify(false); setWalking(false); goHome();
          showToast(X("settings.resetDone"));
        },
      }),
    });
  }
  function changeLanguage(code) { setLangMenu(false); if (storeRef.current) storeRef.current.setLang(code); }

  // ---------- test hooks (web) ----------
  useEffect(() => {
    if (!isWeb || typeof window === "undefined" || !booted || !storeRef.current) return;
    window.__wari = {
      store: storeRef.current,
      getState: () => storeRef.current.getState(),
      go, back: goBack, goHome,
      startYatra: (id) => storeRef.current.startYatra(id),
      endYatra: () => storeRef.current.endYatra(),
      addSteps: (n) => storeRef.current.addSteps(n),
      totals: () => totals(storeRef.current.getState()),
      completed: () => completedRuns(storeRef.current.getState()),
      getChimeCount,
      getTimeState: () => getTimeState(new Date(), storeRef.current.getState().settings.followTime),
      getTimeStateAt: (d) => getTimeStateAt(d),
      phaseAtHour,
      getWalker: (id, km) => walkerPoint(MAP_YATRAS[id], km),
      tts: { getDebug: getTtsDebug },
      map: {
        setCamera: (y) => mapRef.current && mapRef.current.setCamera(y),
        getCamera: () => mapRef.current && mapRef.current.getCamera(),
        getStats: () => mapRef.current && mapRef.current.getStats(),
        recenter: () => mapRef.current && mapRef.current.recenter(),
      },
      validate: (id) => validateYatra(MAP_YATRAS[id]),
      resetAll: () => { storeRef.current.resetAll(); goHome(); },
      yatras: PILGRIMAGES, mapYatras: MAP_YATRAS,
    };
    window.__wariReady = true;
  }, [booted]);

  // ---------- render ----------
  if (!booted || !app) return <View style={styles.screen} />;
  if (!app.registrationDone) return <RegisterScreen lang={lang} setLang={(code) => storeRef.current.setLang(code)} onDone={(p) => { storeRef.current.completeRegistration(p); if (!storeRef.current.getState().active) storeRef.current.startYatra("pandharpur"); }} />;

  const current = stack[stack.length - 1] || null;
  const screenName = current ? current.screen : "home";
  const N = (n) => localizeDigits(lang, n);
  const days = daysSince(active ? localDateString(new Date(active.startedAt)) : today, today);
  const completed = !!active && km >= END;
  const heardCount = heard.length;
  const totalStories = STORIES.reduce((sum, list) => sum + list.length, 0);
  const runs = completedRuns(app);
  const total = totals(app);

  function confirmModal() {
    if (!confirm) return null;
    return (
      <Modal visible transparent animationType="fade" onRequestClose={() => setConfirm(null)}>
        <View style={styles.modalCenter}>
          <View style={styles.confirmBox} testID={confirm.testid}>
            <Text style={styles.confirmTitle}>{confirm.title}</Text>
            {confirm.text ? <Text style={styles.confirmText}>{confirm.text}</Text> : null}
            <Pressable testID="modal-confirm" style={[styles.confirmBtn, confirm.danger && { backgroundColor: "#A33A2B" }]} onPress={() => { const c = confirm; setConfirm(null); c.onConfirm && c.onConfirm(); }}>
              <Text style={styles.confirmBtnText}>{confirm.confirmLabel}</Text>
            </Pressable>
            <Pressable testID="modal-cancel" style={styles.confirmCancel} onPress={() => setConfirm(null)}><Text style={styles.confirmCancelText}>{confirm.cancelLabel}</Text></Pressable>
          </View>
        </View>
      </Modal>
    );
  }

  function storyLabel(s) {
    if (s.titleByLang) return chapterTitle(s, lang);
    return yatra.storyLabels?.[s.id]?.[lang] || (lang === "mr" ? s.label[0] : s.label[1]);
  }

  function mapScreen() {
    return (
      <View style={{ flex: 1 }}>
        <IllustratedMap
          yatra={yatra}
          km={km}
          lang={lang}
          gender={app.profile.gender}
          reduceMotion={settings.reduceMotion}
          onStopPress={(i) => { if (STOPS[i] && STOPS[i].km <= km) openStop(i); }}
        />
        <View style={styles.topCard}>
          <View style={styles.topRow}>
            <View style={styles.topLeft}>
              <Text style={[styles.topTitle, { fontSize: 18 * scale }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{N(Math.floor(km))} / {N(END)} {T("km")}</Text>
              <Text style={[styles.topSub, { fontSize: 12.5 * scale }]} numberOfLines={1}>{next < 0 ? T(yatra.completeKey) : T(yatra.nextKey, { name: stopName(STOPS[next], lang) })}</Text>
            </View>
            <Pressable testID="yatra-switch-btn" style={styles.yatraChip} onPress={() => setYatraMenu(true)}>
              <Text style={styles.yatraChipText} numberOfLines={1}>{tr(lang, T, yatra.titleKey)} ▾</Text>
            </Pressable>
            <Pressable testID="end-yatra-btn" style={styles.endBtn} onPress={askEnd}><Text style={styles.endText} numberOfLines={1}>{X("home.endYatra")}</Text></Pressable>
          </View>
        </View>
        <View style={styles.footer} pointerEvents="box-none">
          <View style={styles.pill}>
            {stepStatus === "counting" ? <Text style={styles.steps}>👣 {N(steps)} <Text style={styles.small}>{T("map.stepsToday")}</Text></Text>
              : stepStatus === "checking" ? <Text style={styles.stepNote}>{T("map.checkingSteps")}</Text>
              : stepStatus === "denied" ? <Pressable onPress={() => (canAskAgain ? retrySteps() : Linking.openSettings())}><Text style={styles.stepNote}>{canAskAgain ? T("map.allowSteps") : T("map.allowStepsSettings")}</Text></Pressable>
              : <Text style={styles.stepNote}>{T("map.stepsUnavailable")}</Text>}
          </View>
          <Pressable testID="assistant-open-btn" style={styles.assistantBtn} onPress={openAssistant}>
            <AssistantOrb size={22} state="idle" animated={false} />
            <Text style={styles.assistantBtnText}>{T("assistant.button")}</Text>
          </Pressable>
          <Pressable style={styles.lang} onPress={() => setLangMenu(true)}><Text style={styles.greenText}>{languageInfo(lang).native} ▾</Text></Pressable>
          {completed ? <Pressable testID="open-recap" style={styles.demo} onPress={() => setRecapVisible(true)}><Text>🏁 {T("recap.title")}</Text></Pressable>
            : <Pressable testID="demo-walk" style={styles.demo} onPress={() => next >= 0 && setWalking(true)}><Text>{T("map.demoWalk")}</Text></Pressable>}
        </View>
      </View>
    );
  }

  function storyScreen() {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.heading}>{T("stories.heading")}</Text>
        {STOPS.map((stop, i) => {
          const open = stop.km <= km;
          const stamps = STORIES[i].filter((s) => heard.includes(s.id)).length;
          return (
            <Pressable key={stop.key} testID={`story-stop-${i}`} disabled={!open} onPress={() => openStop(i)} style={[styles.row, !open && { opacity: 0.4 }]}>
              <Image source={stop.art} resizeMode="contain" style={{ width: 56, height: 56 }} />
              <Text style={styles.rowName}>{stopName(stop, lang)}</Text>
              <Text style={styles.stampCount}>{open ? `✓ ${N(stamps)}/${N(STORIES[i].length)}` : "🔒"}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }

  function storiesEmpty() {
    return (
      <View style={styles.emptyWrap} testID="screen-stories-empty">
        <Text style={styles.emptyTitle}>{X("home.noActive")}</Text>
        <Text style={styles.emptyText}>{X("home.noActiveText")}</Text>
        <Pressable testID="go-yatras-btn" style={styles.primaryBtn} onPress={() => setTab(0)}><Text style={styles.primaryBtnText}>{X("home.chooseYatra")}</Text></Pressable>
      </View>
    );
  }

  // Shown on the walk tab only when no yatra is active (after ending or resetting)
  function startCard() {
    return (
      <View style={styles.emptyWrap} testID="screen-start-yatra">
        <Text style={styles.emptyTitle}>{X("home.chooseYatra")}</Text>
        <Text style={styles.emptyText}>{X("home.noActiveText")}</Text>
        {PILGRIMAGE_IDS.map((id) => {
          const p = PILGRIMAGES[id];
          return (
            <Pressable key={id} testID={`start-yatra-${id}`} style={styles.startYatraBtn} onPress={() => switchYatra(id)}>
              <Image source={p.setupImage} resizeMode="contain" style={styles.startYatraImg} />
              <View style={{ flex: 1 }}>
                <Text style={styles.startYatraTitle}>{tr(lang, T, p.titleKey)}</Text>
                <Text style={styles.startYatraSub}>{tr(lang, T, p.subtitleKey)}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  }

  function storySheet() {
    const story = card !== null && card !== "about" ? STORIES[card]?.[storyIndex] : null;
    const isTts = !!(story && story.tts);
    const dubForStory = story && dub && dub.storyId === story.id ? dub : null;
    const ttsActive = ttsState.state === "playing" || ttsState.state === "speaking" || ttsState.state === "loading";
    const ttsPaused = ttsState.state === "paused";
    const ttsProgress = isTts ? Math.round((ttsState.progress || 0) * 100) : audioStatus?.duration ? Math.min(100, (audioStatus.currentTime / audioStatus.duration) * 100) : 0;
    let body = null;
    if (story) {
      if (isTts) {
        const ct = chapterText(story, lang);
        body = (
          <>
            <Text style={[styles.story, { fontSize: 18 * scale, lineHeight: 28 * scale }]}>{ct.paragraphs.join("\n\n")}</Text>
            {ct.langUsed !== lang ? <Text style={styles.note}>{X("stories.englishFallback")}</Text> : null}
            {story.sourceNotes ? <Text style={styles.note}>{X("stories.sources")}: {story.sourceNotes}{"\n"}{X("stories.traditionNote")}</Text> : null}
          </>
        );
      } else {
        const showDubText = lang !== "mr" && dubForStory?.status === "done" && dubForStory.text;
        body = (
          <>
            <Text style={[styles.story, { fontSize: 18 * scale, lineHeight: 28 * scale }]}>{showDubText ? dubForStory.text : story.text}</Text>
            {lang !== "mr" && dubForStory?.status === "processing" ? <Text style={styles.note}>🌐 {T("stories.dubbing")}{dubForStory.progress ? ` ${N(dubForStory.progress)}%` : ""}{"\n"}{T("stories.dubWait")}</Text> : null}
            {lang !== "mr" && dubForStory?.status === "failed" ? <Text style={styles.note}>{dubErrorText(dubForStory.error)}{"\n"}{T("stories.dubFallbackNote")}</Text> : null}
            {lang !== "mr" && dubForStory?.status === "done" ? <Text style={styles.note}>{T("stories.dubDone")}</Text> : null}
            {lang !== "mr" && !dubForStory ? <Text style={styles.note}>{T("stories.dubHint")}</Text> : null}
          </>
        );
      }
    }
    return (
      <Modal visible={card !== null} transparent animationType="slide" onRequestClose={closeCard}>
        <View style={styles.shade}>
          <View style={styles.sheet} testID="story-sheet">
            <View style={styles.sheetTop}>
              <Pressable testID="back-btn" style={styles.sheetBack} onPress={closeCard}><Text style={styles.sheetBackText}>← {T("setup.back")}</Text></Pressable>
              <Text style={styles.sheetTitle} numberOfLines={1}>{card === "about" ? T("about.changeYatra") : card !== null ? stopName(STOPS[card], lang) : ""}</Text>
            </View>
            {card === "about" ? (
              <>
                <Text style={styles.story}>{T("about.art")}{"\n\n"}{T("about.audio")}{"\n"}{T("about.translations")}{"\n"}{T("about.assistant")}</Text>
                <Pressable style={styles.secondaryBtn} onPress={() => { setCard(null); setYatraMenu(true); }}><Text style={styles.secondaryBtnText}>{T("about.changeYatra")}</Text></Pressable>
                <Pressable style={styles.close} onPress={closeCard}><Text style={[styles.white, styles.rowText]}>{T("close")}</Text></Pressable>
              </>
            ) : card !== null && story ? (
              <>
                <Image source={STOPS[card].art} resizeMode="contain" style={{ width: 84, height: 84 }} />
                <ScrollView style={{ alignSelf: "stretch", flexShrink: 1 }} contentContainerStyle={{ gap: 10 }}>
                  {STORIES[card].map((s, i) => {
                    const activeRow = i === storyIndex;
                    const playingThis = activeRow && (s.tts ? ttsActive : audioStatus?.playing);
                    return (
                      <Pressable key={s.id} testID={`story-row-${i}`} onPress={() => playStory(card, i)} style={[styles.storyRow, activeRow && styles.storyRowActive]}>
                        <Text style={[styles.storyRowLabel, activeRow && styles.white]}>{storyLabel(s)}</Text>
                        <Text style={[styles.storyRowIcon, activeRow && styles.white]}>{heard.includes(s.id) ? "✓ " : ""}{playingThis ? "⏸" : "▶"}</Text>
                      </Pressable>
                    );
                  })}
                  {body}
                </ScrollView>
                <View style={styles.audioBar}><View style={[styles.audioFill, { width: `${ttsProgress}%` }]} /></View>
                {isTts ? (
                  <View style={styles.ttsRow}>
                    <Pressable testID="tts-play" style={styles.playBtn} onPress={() => toggleTts(story)}>
                      <Text style={styles.playText}>{ttsActive ? `⏸ ${X("stories.pause")}` : ttsPaused ? `▶ ${X("stories.resume")}` : `▶ ${X("stories.listen")}`}</Text>
                    </Pressable>
                    <Pressable testID="tts-stop" style={styles.stopBtn} onPress={() => { stopSpeaking(); setTtsState({ state: "idle", progress: 0 }); }}><Text style={styles.stopText}>■</Text></Pressable>
                  </View>
                ) : lang !== "mr" && dubForStory?.status === "processing" ? (
                  <Pressable style={[styles.playBtn, { opacity: 0.6 }]} disabled><Text style={styles.playText}>{T("stories.dubbing")}</Text></Pressable>
                ) : lang !== "mr" && dubForStory?.status === "failed" ? (
                  <Pressable style={styles.playBtn} onPress={togglePlay}><Text style={styles.playText}>{audioStatus?.playing ? `⏸ ${T("pause")}` : `▶ ${T("stories.listenMarathiFallback")}`}</Text></Pressable>
                ) : (
                  <Pressable style={styles.playBtn} onPress={togglePlay}><Text style={styles.playText}>{audioStatus?.playing ? `⏸ ${T("pause")}` : `▶ ${T("listen")}`}</Text></Pressable>
                )}
                <Pressable style={styles.secondaryBtn} onPress={() => { closeCard(); setTab(1); }}><Text style={styles.secondaryBtnText}>{T("stories.allStories")}</Text></Pressable>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    );
  }

  // ---------- non-home screens ----------
  let overlay = null;
  if (screenName === "profile") overlay = <ProfileScreen app={app} T={T} lang={lang} member={current.param || null} todaySteps={todaySteps} todayKm={todayKm} onBack={goBack} onOpenSettings={() => go("settings")} />;
  else if (screenName === "settings") overlay = <SettingsScreen app={app} T={T} lang={lang} onBack={goBack} onSetting={(k, v) => storeRef.current.setSetting(k, v)} onLang={(code) => storeRef.current.setLang(code)} onSaveProfile={(p) => { storeRef.current.updateProfile(p); showToast(X("profile.saved")); }} onReset={askReset} />;

  const tabs = [["🚶", yatra ? yatra.tabKey : "tab.walk"], ["📖", "tab.stories"], ["👪", "tab.dindi"]];
  const dindi = (
    <DindiScreen
      lang={lang}
      km={km}
      endKm={END || 1}
      joinCode={joinCode}
      onJoinHandled={() => setJoinCode(null)}
      completed={completed}
      profileName={app.profile.name}
      onOpenProfile={() => go("profile")}
      onOpenMember={(m) => go("profile", m)}
    />
  );
  let main = null;
  if (!active) {
    if (tab === 1) main = storiesEmpty();
    else if (tab === 2) main = dindi;
    else main = startCard();
  } else if (tab === 0) main = mapScreen();
  else if (tab === 1) main = storyScreen();
  else main = dindi;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.todayBar}>
        <Text testID="today-steps-box" style={styles.todayText}>👣 {N(todaySteps)} {T("map.stepsToday")}</Text>
      </View>
      {overlay || main}
      <View style={styles.tabs}>
        {tabs.map(([icon, key], i) => (
          <Pressable key={key} testID={`tab-${i}`} style={[styles.tab, !overlay && tab === i && { backgroundColor: GREEN }]} onPress={() => { goHome(); setTab(i); }}>
            <Text style={{ fontSize: 24 }}>{icon}</Text>
            <Text style={[!overlay && tab === i && styles.white, { fontSize: 14 * scale }]}>{T(key)}</Text>
            {i === 2 && dindiNotify ? <View style={styles.tabBadge} /> : null}
          </Pressable>
        ))}
      </View>

      {storySheet()}

      {/* Language dropdown on the map screen */}
      <Modal visible={langMenu} transparent animationType="fade" onRequestClose={() => setLangMenu(false)}>
        <View style={styles.langModal}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setLangMenu(false)} />
          <View style={[styles.langMenu, { maxHeight: height * 0.68 }]}>
            <ScrollView contentContainerStyle={{ paddingVertical: 4 }}>
              {LANGUAGES.map((l) => {
                const selected = l.code === lang;
                return (
                  <Pressable key={l.code} testID={`lang-option-${l.code}`} style={[styles.langOption, selected && styles.langOptionSelected]} onPress={() => changeLanguage(l.code)}>
                    <View style={{ flex: 1 }}><Text style={styles.langNative}>{l.native}</Text><Text style={styles.langEnglish}>{l.english}</Text></View>
                    {selected ? <Text style={styles.langCheck}>✓</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Yatra switcher (Pandharpur Wari / Kedarnath Yatra) */}
      <Modal visible={yatraMenu} transparent animationType="fade" onRequestClose={() => setYatraMenu(false)}>
        <View style={styles.langModal}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setYatraMenu(false)} />
          <View style={styles.yatraMenuCard} testID="yatra-menu">
            <Text style={styles.yatraMenuTitle}>{T("about.changeYatra")}</Text>
            {PILGRIMAGE_IDS.map((id) => {
              const p = PILGRIMAGES[id];
              const selected = activeId === id;
              return (
                <Pressable key={id} testID={`yatra-option-${id}`} style={[styles.yatraOption, selected && styles.yatraOptionSelected]} onPress={() => switchYatra(id)}>
                  <Image source={p.setupImage} resizeMode="contain" style={styles.yatraOptionImg} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.yatraOptionTitle}>{tr(lang, T, p.titleKey)}</Text>
                    <Text style={styles.yatraOptionSub}>{tr(lang, T, p.subtitleKey)}</Text>
                  </View>
                  {selected ? <Text style={styles.langCheck}>✓</Text> : null}
                </Pressable>
              );
            })}
            <Pressable testID="yatra-menu-close" style={styles.yatraMenuClose} onPress={() => setYatraMenu(false)}><Text style={styles.yatraMenuCloseText}>{T("close")}</Text></Pressable>
          </View>
        </View>
      </Modal>

      {/* Recap panel shown when the yatra is complete */}
      {yatra ? (<Modal visible={recapVisible} transparent animationType="slide" onRequestClose={() => setRecapVisible(false)}>
        <View style={styles.shade}>
          <View style={styles.sheet}>
            <Text style={styles.heading}>{T("recap.title")}</Text>
            <Text style={styles.note}>{T("recap.congrats")}</Text>
            <Text style={styles.story}>{T("recap.reached", { name: T(yatra.destinationKey) })}</Text>
            <View style={styles.recapGrid}>
              <View style={styles.recapItem}><Text style={styles.recapValue}>👣 {N(active.steps)}</Text><Text style={styles.recapLabel}>{T("recap.steps")}</Text></View>
              <View style={styles.recapItem}><Text style={styles.recapValue}>📍 {N(Math.floor(km))} {T("km")}</Text><Text style={styles.recapLabel}>{T("recap.distance")}</Text></View>
              <View style={styles.recapItem}><Text style={styles.recapValue}>🚩 {N(days)}</Text><Text style={styles.recapLabel}>{T("recap.days")}</Text></View>
              <View style={styles.recapItem}><Text style={styles.recapValue}>✓ {N(heardCount)}/{N(totalStories)}</Text><Text style={styles.recapLabel}>{T("recap.stamps")}</Text></View>
            </View>
            <Pressable style={styles.primaryBtn} onPress={() => { setRecapVisible(false); setTab(1); }}><Text style={styles.primaryBtnText}>{T("recap.seeStories")}</Text></Pressable>
            <Pressable style={styles.secondaryBtn} onPress={() => { setRecapVisible(false); setTab(2); }}><Text style={styles.secondaryBtnText}>{T("recap.openDindi")}</Text></Pressable>
            <Pressable testID="recap-end" style={styles.secondaryBtn} onPress={() => { setRecapVisible(false); askEnd(); }}><Text style={styles.secondaryBtnText}>{X("home.endYatra")}</Text></Pressable>
            <Pressable testID="recap-back" style={styles.close} onPress={() => { setRecapVisible(false); setTab(0); }}><Text style={[styles.white, styles.rowText]}>{T("recap.backToMap")}</Text></Pressable>
          </View>
        </View>
      </Modal>) : null}

      {/* End of day / end of walk: "How was your day?" */}
      <Modal visible={checkin} transparent animationType="slide" onRequestClose={() => setCheckin(false)}>
        <View style={styles.shade}>
          <View style={styles.sheet} testID="checkin-modal">
            <View style={styles.sheetHandle} />
            <Text style={styles.checkinTitle}>{T("checkin.title")}</Text>
            <Text style={styles.checkinQuestion}>{T("checkin.question")}</Text>
            <Pressable testID="checkin-good" style={styles.moodBtn} onPress={() => chooseMood("good")}>
              <Text style={styles.moodEmoji}>😊</Text>
              <Text style={styles.moodText}>{T("checkin.good")}</Text>
            </Pressable>
            <Pressable testID="checkin-okay" style={styles.moodBtn} onPress={() => chooseMood("okay")}>
              <Text style={styles.moodEmoji}>🙂</Text>
              <Text style={styles.moodText}>{T("checkin.okay")}</Text>
            </Pressable>
            <Pressable testID="checkin-not-good" style={styles.moodBtn} onPress={() => chooseMood("not_good")}>
              <Text style={styles.moodEmoji}>😟</Text>
              <Text style={styles.moodText}>{T("checkin.notGood")}</Text>
            </Pressable>
            <Pressable testID="checkin-later" style={styles.moodLater} onPress={() => setCheckin(false)}>
              <Text style={styles.moodLaterText}>{T("checkin.later")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Voice assistant */}
      <AssistantScreen
        visible={assistantOpen}
        lang={lang}
        context={{
          km: Math.floor(km),
          stepsToday: todaySteps,
          nextStop: next >= 0 && yatra ? stopName(STOPS[next], lang) : yatra ? T(yatra.completeKey) : T("home.noActive"),
          days,
        }}
        mood={assistantMood}
        trusted={trusted}
        onSaveTrusted={handleSaveTrusted}
        onClose={() => setAssistantOpen(false)}
      />

      {confirmModal()}
      {toast ? <View style={styles.toast} pointerEvents="none"><Text style={styles.toastText}>{toast}</Text></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "white" },
  white: { color: "white" },
  topCard: { position: "absolute", top: 6, left: 10, right: 10, backgroundColor: "rgba(255,255,255,0.96)", borderWidth: 2, borderColor: GREEN, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 8 },
  todayBar: { paddingTop: (StatusBar.currentHeight || 0) + 6, paddingBottom: 6, paddingHorizontal: 14, alignItems: "center", backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#D8E2DC" },
  todayText: { fontSize: 15, fontWeight: "bold", color: GREEN },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  topLeft: { flexShrink: 0, maxWidth: "46%" },
  info: { fontSize: 24, color: GREEN, paddingHorizontal: 4 },
  topTitle: { fontWeight: "bold", color: "#164534", textAlign: "left" },
  topSub: { color: "#4a5a50", textAlign: "left" },
  youBox: { borderWidth: 2, borderColor: "#D8E2DC", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: "#fff", maxWidth: 84 },
  youText: { fontWeight: "bold", color: "#164534", fontSize: 13 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: "#D8E2DC", alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  iconText: { fontSize: 18, color: GREEN },
  seasonBadge: { alignSelf: "center", backgroundColor: "#FFF1DF", color: "#7A4408", fontWeight: "bold", fontSize: 13, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  completeBanner: { backgroundColor: "#FFF1DF", borderWidth: 2, borderColor: "#E8871E", borderRadius: 12, padding: 8 },
  completeTitle: { fontWeight: "bold", color: "#7A4408", fontSize: 15 },
  completeText: { color: "#7A4408", fontSize: 12 },
  walkBtn: { backgroundColor: GREEN, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9 },
  walkText: { color: "#fff", fontWeight: "bold", fontSize: 14 },
  smallBtn: { backgroundColor: "#fff", borderWidth: 2, borderColor: GREEN, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
  smallBtnText: { color: GREEN, fontWeight: "bold", fontSize: 14 },
  endBtn: { backgroundColor: "#fff", borderWidth: 2, borderColor: "#A33A2B", borderRadius: 12, paddingHorizontal: 9, paddingVertical: 7, flexShrink: 0 },
  endText: { color: "#A33A2B", fontWeight: "bold", fontSize: 13.5 },
  footer: { position: "absolute", bottom: 8, left: 12, right: 12, alignItems: "center", gap: 8 },
  pill: { backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 40, paddingHorizontal: 20 },
  steps: { fontSize: 32, fontWeight: "bold", color: INK },
  stepNote: { fontSize: 15, fontWeight: "bold", color: INK, paddingVertical: 8 },
  small: { fontSize: 15 },
  assistantBtn: { alignSelf: "flex-end", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 16, paddingLeft: 4, paddingRight: 14, paddingVertical: 2 },
  assistantBtnText: { color: GREEN, fontWeight: "bold", fontSize: 16 },
  lang: { alignSelf: "flex-end", backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6 },
  greenText: { color: GREEN, fontWeight: "bold", fontSize: 16 },
  langModal: { flex: 1, backgroundColor: "#0006" },
  langMenu: { position: "absolute", right: 12, bottom: 140, width: 230, backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 16, padding: 4 },
  langOption: { flexDirection: "row", alignItems: "center", paddingVertical: 5, paddingHorizontal: 12, borderRadius: 12 },
  langOptionSelected: { backgroundColor: "#eaf3ee" },
  langNative: { fontSize: 17, fontWeight: "bold", color: INK },
  langEnglish: { fontSize: 12, color: "#4a5a50" },
  langCheck: { fontSize: 18, fontWeight: "bold", color: GREEN, marginLeft: 8 },
  demo: { backgroundColor: "white", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 4 },
  tabs: { flexDirection: "row", borderTopWidth: 2, borderColor: GREEN, paddingBottom: 20, backgroundColor: "#fff" },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8 },
  page: { padding: 18, paddingTop: 16, gap: 10 },
  heading: { fontSize: 26, fontWeight: "bold", color: INK, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, borderWidth: 2, borderColor: GREEN, borderRadius: 18, padding: 8, backgroundColor: "#fff" },
  rowName: { flex: 1, fontSize: 19, fontWeight: "bold", color: INK },
  rowText: { fontSize: 19, fontWeight: "bold" },
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0006" },
  sheet: { backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 16, paddingBottom: 30, alignItems: "center", gap: 10, maxHeight: "92%" },
  sheetTop: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 10 },
  sheetBack: { minHeight: 42, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 21, borderWidth: 2, borderColor: GREEN, backgroundColor: "#fff", justifyContent: "center" },
  sheetBackText: { color: GREEN, fontWeight: "bold", fontSize: 16 },
  sheetTitle: { flex: 1, fontSize: 19, fontWeight: "bold", color: "#164534" },
  story: { fontSize: 18, lineHeight: 28, textAlign: "center", color: INK },
  note: { fontSize: 14, textAlign: "center", color: "#666" },
  storyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 2, borderColor: GREEN, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  storyRowActive: { backgroundColor: GREEN },
  storyRowLabel: { fontSize: 17, fontWeight: "bold", color: INK, flex: 1, paddingRight: 8 },
  storyRowIcon: { fontSize: 18, fontWeight: "bold", color: GREEN },
  audioBar: { alignSelf: "stretch", height: 8, borderRadius: 4, backgroundColor: "#ddd", overflow: "hidden" },
  audioFill: { height: 8, backgroundColor: GREEN },
  playBtn: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: SAFFRON, borderWidth: 2, borderColor: INK, borderRadius: 30, padding: 14 },
  playText: { fontSize: 19, fontWeight: "bold", color: INK, textAlign: "center" },
  ttsRow: { alignSelf: "stretch", flexDirection: "row", gap: 8, alignItems: "center" },
  stopBtn: { width: 54, height: 54, borderRadius: 27, borderWidth: 2, borderColor: GREEN, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  stopText: { fontSize: 20, color: GREEN, fontWeight: "bold" },
  stampCount: { fontSize: 16, fontWeight: "bold", color: GREEN },
  close: { alignSelf: "stretch", alignItems: "center", backgroundColor: GREEN, borderRadius: 30, padding: 14 },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#DCE5DF", marginBottom: 4 },
  checkinTitle: { fontSize: 25, fontWeight: "bold", color: INK, textAlign: "center" },
  checkinQuestion: { fontSize: 15, color: "#5E6F66", textAlign: "center", marginBottom: 4 },
  moodBtn: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#F4F8F5", borderRadius: 18, paddingVertical: 13, paddingHorizontal: 18 },
  moodEmoji: { fontSize: 24 },
  moodText: { fontSize: 19, fontWeight: "bold", color: INK },
  moodLater: { paddingVertical: 8, paddingHorizontal: 12 },
  moodLaterText: { fontSize: 16, fontWeight: "bold", color: "#5E6F66" },
  tabBadge: { position: "absolute", top: 4, right: 22, width: 12, height: 12, borderRadius: 6, backgroundColor: SAFFRON, borderWidth: 2, borderColor: INK },
  secondaryBtn: { alignSelf: "stretch", alignItems: "center", backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 30, padding: 12 },
  secondaryBtnText: { fontSize: 18, fontWeight: "bold", color: GREEN },
  primaryBtn: { alignSelf: "stretch", alignItems: "center", backgroundColor: SAFFRON, borderWidth: 2, borderColor: INK, borderRadius: 30, padding: 14 },
  primaryBtnText: { fontSize: 19, fontWeight: "bold", color: INK },
  recapGrid: { alignSelf: "stretch", flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "center" },
  recapItem: { width: "46%", alignItems: "center", borderWidth: 2, borderColor: "#d5ddd6", borderRadius: 16, paddingVertical: 10, paddingHorizontal: 6 },
  recapValue: { fontSize: 20, fontWeight: "bold", color: INK, textAlign: "center" },
  recapLabel: { fontSize: 13, color: "#4a5a50", textAlign: "center", marginTop: 2 },
  emptyWrap: { flex: 1, justifyContent: "center", padding: 24, gap: 12, backgroundColor: "#F7F8F5" },
  emptyTitle: { fontSize: 22, fontWeight: "bold", color: "#164534", textAlign: "center" },
  emptyText: { fontSize: 16, color: "#5B6B62", textAlign: "center" },
  modalCenter: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: "#0006" },
  confirmBox: { width: "100%", maxWidth: 420, backgroundColor: "#fff", borderRadius: 20, padding: 20, gap: 12 },
  confirmTitle: { fontSize: 21, fontWeight: "bold", color: "#164534" },
  confirmText: { fontSize: 16, color: "#3d4a43", lineHeight: 23 },
  confirmBtn: { minHeight: 54, alignItems: "center", justifyContent: "center", backgroundColor: GREEN, borderRadius: 14 },
  confirmBtnText: { color: "#fff", fontSize: 19, fontWeight: "bold" },
  confirmCancel: { minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 2, borderColor: "#D8E2DC" },
  confirmCancelText: { color: GREEN, fontSize: 17, fontWeight: "bold" },
  toast: { position: "absolute", bottom: 90, left: 24, right: 24, alignItems: "center" },
  toastText: { backgroundColor: "#164534", color: "#fff", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, overflow: "hidden", fontSize: 15, textAlign: "center" },
  yatraChip: { backgroundColor: "#EAF3EE", borderRadius: 999, borderWidth: 1, borderColor: "#CFE0D6", paddingHorizontal: 9, paddingVertical: 5, flexShrink: 1, minWidth: 0 },
  yatraChipText: { color: GREEN, fontWeight: "bold", fontSize: 12 },
  startYatraBtn: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#fff", borderWidth: 2, borderColor: GREEN, borderRadius: 18, padding: 12 },
  startYatraImg: { width: 56, height: 56 },
  startYatraTitle: { fontSize: 19, fontWeight: "bold", color: "#164534" },
  startYatraSub: { fontSize: 14, color: "#5B6B62" },
  yatraMenuCard: { backgroundColor: "#fff", borderRadius: 22, borderWidth: 2, borderColor: GREEN, padding: 14, gap: 10 },
  yatraMenuTitle: { fontSize: 20, fontWeight: "bold", color: "#164534", textAlign: "center" },
  yatraOption: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, padding: 8, borderWidth: 2, borderColor: "#E4ECE7" },
  yatraOptionSelected: { backgroundColor: "#EAF3EE", borderColor: GREEN },
  yatraOptionImg: { width: 48, height: 48 },
  yatraOptionTitle: { fontSize: 18, fontWeight: "bold", color: INK },
  yatraOptionSub: { fontSize: 13, color: "#5B6B62" },
  yatraMenuClose: { alignItems: "center", paddingVertical: 10 },
  yatraMenuCloseText: { color: GREEN, fontWeight: "bold", fontSize: 17 },
});
