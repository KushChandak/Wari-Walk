import { useEffect, useRef, useState } from "react";
import { AppState, Image, Linking, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Asset } from "expo-asset";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { STOPS } from "./stops";
import { STORIES } from "./stories";
import { STORY_LABELS } from "./story_labels";
import { useDailySteps } from "./useDailySteps";
import SetupScreen from "./SetupScreen";
import DindiScreen from "./DindiScreen";
import AssistantScreen from "./AssistantScreen";
import AssistantOrb from "./AssistantOrb";
import { loadCheckin, loadTrusted, saveCheckin, saveTrusted } from "./assistant";
import { getStoryDub, parseJoinCode, requestStoryDub } from "./dindi";
import { DEFAULT_LANG, LANGUAGES, isLanguage, languageInfo, localizeDigits, makeT } from "./i18n";

const GREEN = "#1E5B43", SAFFRON = "#FFB347", INK = "#1F2A24";
const SETUP_KEY = "wari-walk/setup";
const HEARD_KEY = "wari-walk/heard";
const MAP = require("./assets/wari/map.jpg");
const WALKER = require("./assets/wari/walker.png");
const END = STOPS[STOPS.length - 1].km;
const START_KM = 0; // the walker starts at Alandi, the first stop
const KM_PER_STEP = 0.0007; // 0.7 m per step, about 1,400 steps per km

// Local date as YYYY-MM-DD (not UTC, so the day changes at local midnight)
function localDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Day 1 is the day the Wari started (setup was finished)
function daysSince(startDate, todayStr) {
  if (!startDate) return 1;
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const start = new Date(sy, sm - 1, sd);
  const today = new Date(ty, tm - 1, td);
  return Math.max(1, Math.round((today - start) / 86400000) + 1);
}

// expo-audio's player.replace() on Android needs a resolved { uri } source, not a require() number
function audioSource(moduleId) {
  const asset = Asset.fromModule(moduleId);
  return { uri: asset.localUri ?? asset.uri, assetId: moduleId };
}

// Where the walker stands on the road for a given distance
function roadPoint(km) {
  let i = 0;
  while (i < STOPS.length - 2 && km >= STOPS[i + 1].km) i++;
  const a = STOPS[i], b = STOPS[i + 1];
  const t = Math.min(1, (km - a.km) / (b.km - a.km));
  const u = 1 - t;
  const mix = (p0, p1, p2, p3) => u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  return { x: mix(a.x, a.x, b.x, b.x), y: mix(a.y, a.y - 55, b.y + 55, b.y), t };
}

export default function App() {
  // State: when any of these change, the screen redraws
  const [demoKm, setDemoKm] = useState(0); // extra distance from the demo button
  const [lang, setLang] = useState(DEFAULT_LANG); // UI language code, e.g. "mr", "hi", "en"
  const [langMenu, setLangMenu] = useState(false); // language dropdown on the map screen
  const [tab, setTab] = useState(0);
  const [card, setCard] = useState(null);
  const [storyIndex, setStoryIndex] = useState(0);
  const [heard, setHeard] = useState([]); // ids of stories that have been listened to
  const [walking, setWalking] = useState(false);
  const [setup, setSetup] = useState("loading"); // "loading" | "needed" | "done"
  const [startDate, setStartDate] = useState(null); // YYYY-MM-DD, set when setup is first finished
  const [today, setToday] = useState(localDateString()); // refreshed when the app comes back to the foreground
  const [joinCode, setJoinCode] = useState(null); // invite code from a dindi link, waiting to be joined
  const [dub, setDub] = useState(null); // on-demand dub state: { storyId, lang, status, progress, url, text, error }
  const [assistantOpen, setAssistantOpen] = useState(false); // voice assistant screen
  const [assistantMood, setAssistantMood] = useState(null); // mood passed to the assistant greeting
  const [checkin, setCheckin] = useState(false); // "How was your day?" popup
  const [mood, setMood] = useState(null); // today's mood: good | okay | not_good
  const [trusted, setTrusted] = useState({ name: "", phone: "" }); // trusted person, saved on this phone
  const [checkinLoaded, setCheckinLoaded] = useState(false);
  const checkinDate = useRef(null); // YYYY-MM-DD of the last check-in
  const checkinLoadedRef = useRef(false);
  const pendingCheckin = useRef(false); // a stop was reached; ask when its story sheet closes
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const scroll = useRef(null);
  const loadedStory = useRef(null); // id of the story currently loaded in the audio player
  const currentStoryId = useRef(null); // story selected in the sheet
  const dubCache = useRef({}); // "storyId|lang" -> { url, text }
  const dubTimer = useRef(null);
  const dubAlive = useRef(true);
  const player = useAudioPlayer(null);
  const audioStatus = useAudioPlayerStatus(player);
  const { width, height } = useWindowDimensions();
  const { steps, totalSteps, status: stepStatus, canAskAgain, retry: retrySteps } = useDailySteps(setup === "done");
  const totalStepsRef = useRef(totalSteps);
  totalStepsRef.current = totalSteps;

  // First launch: show the setup screen until it has been completed once
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(SETUP_KEY)
      .then((raw) => {
        if (!alive) return;
        if (raw) {
          const saved = JSON.parse(raw);
          if (isLanguage(saved.lang)) setLang(saved.lang);
          if (saved.done) {
            let sd = saved.startDate;
            if (!sd) {
              // Older installs finished setup before startDate existed: start counting today
              sd = localDateString();
              AsyncStorage.setItem(SETUP_KEY, JSON.stringify({ ...saved, startDate: sd })).catch(() => {});
            }
            setStartDate(sd);
          }
          setSetup(saved.done ? "done" : "needed");
        } else {
          setSetup("needed");
        }
      })
      .catch(() => {
        if (alive) setSetup("needed");
      });
    return () => {
      alive = false;
    };
  }, []);

  // Refresh the day count when the app comes back to the foreground (e.g. next morning)
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        setToday(localDateString());
        maybeCheckin(false);
      }
    });
    return () => sub.remove();
  }, []);

  // Load the trusted person and today's check-in from this phone
  useEffect(() => {
    loadTrusted()
      .then((t) => {
        if (t.name) setTrusted(t);
      })
      .catch(() => {});
    loadCheckin()
      .then((c) => {
        if (c) {
          checkinDate.current = c.date;
          if (c.date === localDateString()) setMood(c.mood);
        }
      })
      .catch(() => {})
      .finally(() => {
        checkinLoadedRef.current = true;
        setCheckinLoaded(true);
      });
  }, []);

  // After 7 pm, ask how the day was (once a day)
  useEffect(() => {
    if (setup === "done" && checkinLoaded) maybeCheckin(false);
  }, [setup, checkinLoaded]);

  // Show the "How was your day?" popup if it has not been answered today.
  // force = true when a stop is reached (any time of day).
  function maybeCheckin(force) {
    if (setupRef.current !== "done" || !checkinLoadedRef.current) return;
    if (checkinDate.current === localDateString()) return;
    if (!force && new Date().getHours() < 19) return;
    setCheckin(true);
  }

  // The mood buttons: save it, then open the assistant with a matching greeting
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

  // A dindi invite link opened the app: wariwalk://join/<code> or https://<server>/join/<code>
  useEffect(() => {
    const handle = (url) => {
      const code = parseJoinCode(url);
      if (code) setJoinCode(code);
    };
    Linking.getInitialURL()
      .then((url) => {
        if (url) handle(url);
      })
      .catch(() => {});
    const sub = Linking.addEventListener("url", (event) => handle(event.url));
    return () => sub.remove();
  }, []);

  // When an invite code arrives, show the Dindi tab so the join card is visible
  useEffect(() => {
    if (joinCode && setup === "done") setTab(2);
  }, [joinCode, setup]);

  // Load the stories that were already heard, and let audio play on silent mode
  useEffect(() => {
    AsyncStorage.getItem(HEARD_KEY)
      .then((raw) => {
        if (raw) setHeard(JSON.parse(raw));
      })
      .catch(() => {});
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  // Stop any dub polling when the app unmounts
  useEffect(() => {
    dubAlive.current = true;
    return () => {
      dubAlive.current = false;
      if (dubTimer.current) clearTimeout(dubTimer.current);
    };
  }, []);

  // Mark a story as heard (stamp) and save it
  function markHeard(id) {
    setHeard((old) => {
      if (old.includes(id)) return old;
      const next = [...old, id];
      AsyncStorage.setItem(HEARD_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }

  // When a story finishes playing, give its stamp
  useEffect(() => {
    if (!audioStatus?.didJustFinish) return;
    if (card === null || card === "about") return;
    const story = STORIES[card]?.[storyIndex];
    if (story) markHeard(story.id);
  }, [audioStatus?.didJustFinish]);

  function stopDubPolling() {
    if (dubTimer.current) {
      clearTimeout(dubTimer.current);
      dubTimer.current = null;
    }
  }

  function playDubUrl(url) {
    player.replace({ uri: url });
    player.play();
  }

  function playMarathi(story) {
    loadedStory.current = story.id;
    player.replace(audioSource(story.audio));
    player.play();
  }

  // Poll the server while Sarvam dubs the story, then play it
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
          loadedStory.current = story.id;
          playDubUrl(res.url);
        } else if (res.status === "failed") {
          setDub({ storyId: story.id, lang: dubLang, status: "failed", error: res.error });
        } else {
          setDub((old) => (old && old.storyId === story.id ? { ...old, progress: res.progress || 0 } : old));
          pollDub(story, dubLang, key);
        }
      } catch (e) {
        if (!dubAlive.current || currentStoryId.current !== story.id) return;
        setDub({ storyId: story.id, lang: dubLang, status: "failed", error: e.code || e.message });
      }
    }, 4000);
  }

  // Ask the server to dub this story into the current language (cached after the first time)
  function startDub(story, dubLang) {
    stopDubPolling();
    const key = `${story.id}|${dubLang}`;
    const cached = dubCache.current[key];
    if (cached) {
      setDub({ storyId: story.id, lang: dubLang, status: "done", progress: 100, url: cached.url, text: cached.text });
      loadedStory.current = story.id;
      playDubUrl(cached.url);
      return;
    }
    setDub({ storyId: story.id, lang: dubLang, status: "processing", progress: 0 });
    loadedStory.current = null;
    requestStoryDub(story.id, dubLang)
      .then((res) => {
        if (!dubAlive.current || currentStoryId.current !== story.id) return;
        if (res.status === "done") {
          dubCache.current[key] = { url: res.url, text: res.text };
          setDub({ storyId: story.id, lang: dubLang, status: "done", progress: 100, url: res.url, text: res.text });
          loadedStory.current = story.id;
          playDubUrl(res.url);
        } else {
          pollDub(story, dubLang, key);
        }
      })
      .catch((e) => {
        if (!dubAlive.current || currentStoryId.current !== story.id) return;
        setDub({ storyId: story.id, lang: dubLang, status: "failed", error: e.code || e.message });
      });
  }

  function openStop(i) {
    stopDubPolling();
    currentStoryId.current = null;
    setDub(null);
    setStoryIndex(0);
    setCard(i);
  }

  function closeCard() {
    stopDubPolling();
    currentStoryId.current = null;
    player.pause();
    loadedStory.current = null;
    setCard(null);
    setDub(null);
    // Reached a stop and finished with its stories: ask how the day was
    if (pendingCheckin.current) {
      pendingCheckin.current = false;
      maybeCheckin(true);
    }
  }

  function playStory(stopIdx, idx) {
    const story = STORIES[stopIdx][idx];
    setStoryIndex(idx);
    currentStoryId.current = story.id;
    if (lang === "mr") {
      stopDubPolling();
      setDub(null);
      playMarathi(story);
      return;
    }
    startDub(story, lang);
  }

  function togglePlay() {
    if (card === null || card === "about") return;
    const story = STORIES[card][storyIndex];
    if (lang !== "mr") {
      if (!dub || dub.storyId !== story.id) {
        currentStoryId.current = story.id;
        startDub(story, lang);
        return;
      }
      if (dub.status === "processing") return;
      if (dub.status === "failed") {
        // Dubbing failed or limit reached: fall back to the bundled Marathi audio
        if (audioStatus?.playing) {
          player.pause();
          return;
        }
        if (loadedStory.current !== story.id) {
          playMarathi(story);
          return;
        }
        if (audioStatus?.didJustFinish || (audioStatus?.duration > 0 && audioStatus.currentTime >= audioStatus.duration - 0.2)) {
          player.seekTo(0);
        }
        player.play();
        return;
      }
      if (audioStatus?.playing) {
        player.pause();
        return;
      }
      if (loadedStory.current !== story.id) {
        loadedStory.current = story.id;
        playDubUrl(dub.url);
        return;
      }
      if (audioStatus?.didJustFinish || (audioStatus?.duration > 0 && audioStatus.currentTime >= audioStatus.duration - 0.2)) {
        player.seekTo(0);
      }
      player.play();
      return;
    }
    if (audioStatus?.playing) {
      player.pause();
      return;
    }
    if (loadedStory.current !== story.id) {
      playMarathi(story);
      return;
    }
    if (audioStatus?.didJustFinish || (audioStatus?.duration > 0 && audioStatus.currentTime >= audioStatus.duration - 0.2)) {
      player.seekTo(0);
    }
    player.play();
  }

  function dubErrorText(code) {
    if (code === "budget_exceeded") return T("stories.dubLimit");
    if (code === "dubbing_not_configured") return T("stories.dubNotConfigured");
    if (code === "timeout" || code === "not_configured") return T("stories.dubServerError");
    return T("stories.dubFailed");
  }

  // Save the setup result, then enter the app. The first finish sets the Wari start date.
  function finishSetup() {
    const sd = startDate || localDateString();
    const data = { done: true, lang, pilgrimage: "pandharpur", startDate: sd };
    setStartDate(sd);
    setSetup("done");
    AsyncStorage.setItem(SETUP_KEY, JSON.stringify(data)).catch(() => {});
  }

  // Remember the language when it is switched in the app (keep the start date)
  function changeLanguage(code) {
    setLang(code);
    setLangMenu(false);
    const data = { done: true, lang: code, pilgrimage: "pandharpur", startDate: startDate || localDateString() };
    AsyncStorage.setItem(SETUP_KEY, JSON.stringify(data)).catch(() => {});
  }

  const days = daysSince(startDate, today);
  const T = makeT(lang);
  const N = (n) => localizeDigits(lang, n);
  // All steps ever counted move the walker along the road (today's steps are shown in the pill)
  const km = Math.min(END, START_KM + totalSteps * KM_PER_STEP + demoKm);
  const next = STOPS.findIndex((s) => s.km > km); // -1 when finished

  // Map units (360 wide) to screen pixels
  const s = width / 360;
  const place = (x, y, w, h) => ({ position: "absolute", left: x * s, top: (y + 110) * s, width: w * s, height: h * s });
  const walker = roadPoint(km);
  const walkerX = walker.x - 52 - 48 * Math.max(0, (walker.t - 0.8) / 0.2);
  const follow = () => scroll.current?.scrollTo({ y: (walker.y + 110) * s - height * 0.45, animated: false });

  // Demo: walk to the next stop, a little every 30 ms
  useEffect(() => {
    if (!walking) return;
    const goal = STOPS[next].km;
    const timer = setInterval(() => {
      setDemoKm((old) => {
        const current = START_KM + totalStepsRef.current * KM_PER_STEP + old;
        if (current >= goal) return old;
        return old + Math.min(0.2, goal - current);
      });
    }, 30);
    return () => clearInterval(timer);
  }, [walking]);

  // Follow the walker, and open the story when a new stop is reached
  const prevKm = useRef(km);
  useEffect(() => {
    follow();
    const reached = STOPS.findIndex((stop) => stop.km > prevKm.current && stop.km <= km);
    prevKm.current = km;
    if (reached >= 0) {
      setWalking(false);
      openStop(reached);
      pendingCheckin.current = true;
    }
  }, [km]);

  if (setup === "loading") return <View style={styles.screen} />;
  if (setup === "needed") return <SetupScreen lang={lang} setLang={setLang} onFinish={finishSetup} />;

  function mapScreen() {
    return (
      <View style={{ flex: 1 }}>
        <ScrollView ref={scroll} onContentSizeChange={follow} showsVerticalScrollIndicator={false}>
          <View style={{ height: 1800 * s, overflow: "hidden" }}>
            {/* The map, with flipped copies above and below */}
            <Image source={MAP} style={[place(0, -1498.5, 360, 1500), { transform: [{ scaleY: -1 }] }]} />
            <Image source={MAP} style={[place(0, 1498.5, 360, 1500), { transform: [{ scaleY: -1 }] }]} />
            <Image source={MAP} style={place(0, 0, 360, 1500)} />

            {STOPS.map((stop, i) => {
              const done = stop.km <= km;
              const size = i === STOPS.length - 1 ? 136 : 76;
              const lx = stop.x < 190 ? stop.x + 28 : stop.x - 146;
              const ly = i === next ? stop.y - 58 : i === next - 1 ? stop.y + 8 : stop.y - 8;
              return (
                <View key={stop.name[1]}>
                  <View style={[place(stop.x - 24, stop.y - 24, 48, 48), styles.circle, { borderRadius: 24 * s }, done && { backgroundColor: GREEN }]} />
                  <Image source={stop.art} resizeMode="contain" style={place(stop.x - size / 2, stop.y - (size === 76 ? 62 : 108), size, size)} />
                  <Pressable onPress={() => done && openStop(i)} style={[place(lx, ly, 118, 42), styles.label, done && styles.labelDone, i === next && styles.labelNext]}>
                    <Text style={[styles.labelName, done && styles.white, { fontSize: 15 * s }]}>{T(stop.key)}</Text>
                    <Text style={[done && styles.white, { fontSize: 9 * s }]}>
                      {i === next ? `${N(Math.ceil(stop.km - km))} ${T("kmToGo")}` : `${done ? "✓ " : ""}${N(stop.km)} ${T("km")}`}
                    </Text>
                  </Pressable>
                </View>
              );
            })}

            <View style={[place(walkerX + 3, walker.y + 12, 60, 20), styles.ring]} />
            <Image source={WALKER} resizeMode="contain" style={place(walkerX, walker.y - 74, 66, 100)} />
          </View>
        </ScrollView>

        <View style={styles.top}>
          <Pressable onPress={() => setCard("about")}><Text style={styles.info}>ⓘ</Text></Pressable>
          <View style={{ alignItems: "center" }}>
            <Text style={styles.topText}>{next < 0 ? T("map.wariComplete") : T("map.nextVillage", { name: T(STOPS[next].key) })}</Text>
            <Text style={styles.topText}>{N(Math.floor(km))}/{N(END)} {T("km")}</Text>
          </View>
          <Text style={styles.topText}>🚩{N(days)}{"\n"}{T("days")}</Text>
        </View>

        <View style={styles.footer} pointerEvents="box-none">
          <View style={styles.pill}>
            {stepStatus === "counting" ? (
              <Text style={styles.steps}>👣 {N(steps)} <Text style={styles.small}>{T("map.stepsToday")}</Text></Text>
            ) : stepStatus === "checking" ? (
              <Text style={styles.stepNote}>{T("map.checkingSteps")}</Text>
            ) : stepStatus === "denied" ? (
              <Pressable onPress={() => (canAskAgain ? retrySteps() : Linking.openSettings())}>
                <Text style={styles.stepNote}>
                  {canAskAgain ? T("map.allowSteps") : T("map.allowStepsSettings")}
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.stepNote}>{T("map.stepsUnavailable")}</Text>
            )}
          </View>
          <Pressable testID="assistant-open-btn" style={styles.assistantBtn} onPress={openAssistant}>
            <AssistantOrb size={22} state="idle" animated={false} />
            <Text style={styles.assistantBtnText}>{T("assistant.button")}</Text>
          </Pressable>
          <Pressable style={styles.lang} onPress={() => setLangMenu(true)}>
            <Text style={styles.greenText}>{languageInfo(lang).native} ▾</Text>
          </Pressable>
          <Pressable style={styles.demo} onPress={() => next >= 0 && setWalking(true)}><Text>{T("map.demoWalk")}</Text></Pressable>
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
            <Pressable key={stop.name[1]} disabled={!open} onPress={() => openStop(i)} style={[styles.row, !open && { opacity: 0.4 }]}>
              <Image source={stop.art} resizeMode="contain" style={{ width: 56, height: 56 }} />
              <Text style={styles.rowName}>{T(stop.key)}</Text>
              <Text style={styles.stampCount}>{open ? `✓ ${N(stamps)}/${N(3)}` : "🔒"}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }

  const tabs = [["🚶", "tab.walk"], ["📖", "tab.stories"], ["👪", "tab.dindi"]];

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      {tab === 0 ? (
        mapScreen()
      ) : tab === 1 ? (
        storyScreen()
      ) : (
        <DindiScreen lang={lang} km={km} endKm={END} joinCode={joinCode} onJoinHandled={() => setJoinCode(null)} />
      )}

      <View style={styles.tabs}>
        {tabs.map(([icon, key], i) => (
          <Pressable key={key} style={[styles.tab, tab === i && { backgroundColor: GREEN }]} onPress={() => setTab(i)}>
            <Text style={{ fontSize: 24 }}>{icon}</Text>
            <Text style={tab === i && styles.white}>{T(key)}</Text>
          </Pressable>
        ))}
      </View>

      {/* Card that slides up for a stop's stories, or for About */}
      <Modal visible={card !== null} transparent animationType="slide" onRequestClose={closeCard}>
        <View style={styles.shade}>
          <View style={styles.sheet}>
            {card === "about" ? (
              <>
                <Text style={styles.story}>
                  {T("about.art")}{"\n\n"}{T("about.audio")}{"\n"}{T("about.translations")}{"\n"}{T("about.assistant")}
                </Text>
                <Pressable style={styles.close} onPress={closeCard}><Text style={[styles.white, styles.rowText]}>{T("close")}</Text></Pressable>
              </>
            ) : card !== null && (
              <>
                <Image source={STOPS[card].art} resizeMode="contain" style={{ width: 110, height: 110 }} />
                <Text style={styles.heading}>{T(STOPS[card].key)}</Text>
                <ScrollView style={{ alignSelf: "stretch", flexShrink: 1 }} contentContainerStyle={{ gap: 10 }}>
                  {STORIES[card].map((s, i) => {
                    const active = i === storyIndex;
                    const playingThis = active && audioStatus?.playing;
                    return (
                      <Pressable key={s.id} onPress={() => playStory(card, i)} style={[styles.storyRow, active && styles.storyRowActive]}>
                        <Text style={[styles.storyRowLabel, active && styles.white]}>
                          {STORY_LABELS[s.id]?.[lang] || (lang === "mr" ? s.label[0] : s.label[1])}
                        </Text>
                        <Text style={[styles.storyRowIcon, active && styles.white]}>
                          {heard.includes(s.id) ? "✓ " : ""}{playingThis ? "⏸" : "▶"}
                        </Text>
                      </Pressable>
                    );
                  })}
                  {(() => {
                    const story = STORIES[card][storyIndex];
                    const dubForStory = dub && dub.storyId === story.id ? dub : null;
                    const showDubText = lang !== "mr" && dubForStory?.status === "done" && dubForStory.text;
                    return (
                      <>
                        <Text style={styles.story}>{showDubText ? dubForStory.text : story.text}</Text>
                        {lang !== "mr" && dubForStory?.status === "processing" && (
                          <Text style={styles.note}>
                            🌐 {T("stories.dubbing")}{dubForStory.progress ? ` ${N(dubForStory.progress)}%` : ""}{"\n"}
                            {T("stories.dubWait")}
                          </Text>
                        )}
                        {lang !== "mr" && dubForStory?.status === "failed" && (
                          <Text style={styles.note}>{dubErrorText(dubForStory.error)}</Text>
                        )}
                        {lang !== "mr" && dubForStory?.status === "done" && (
                          <Text style={styles.note}>{T("stories.dubDone")}</Text>
                        )}
                        {lang !== "mr" && !dubForStory && (
                          <Text style={styles.note}>{T("stories.dubHint")}</Text>
                        )}
                      </>
                    );
                  })()}
                </ScrollView>
                <View style={styles.audioBar}>
                  <View style={[styles.audioFill, { width: `${audioStatus?.duration ? Math.min(100, (audioStatus.currentTime / audioStatus.duration) * 100) : 0}%` }]} />
                </View>
                {(() => {
                  const story = STORIES[card][storyIndex];
                  const dubForStory = dub && dub.storyId === story.id ? dub : null;
                  if (lang !== "mr" && dubForStory?.status === "processing") {
                    return (
                      <Pressable style={[styles.playBtn, { opacity: 0.6 }]} disabled>
                        <Text style={styles.playText}>{T("stories.dubbing")}</Text>
                      </Pressable>
                    );
                  }
                  if (lang !== "mr" && dubForStory?.status === "failed") {
                    return (
                      <Pressable style={styles.playBtn} onPress={togglePlay}>
                        <Text style={styles.playText}>
                          {audioStatus?.playing ? `⏸ ${T("pause")}` : `▶ ${T("stories.listenMarathi")}`}
                        </Text>
                      </Pressable>
                    );
                  }
                  return (
                    <Pressable style={styles.playBtn} onPress={togglePlay}>
                      <Text style={styles.playText}>{audioStatus?.playing ? `⏸ ${T("pause")}` : `▶ ${T("listen")}`}</Text>
                    </Pressable>
                  );
                })()}
                <Pressable style={styles.close} onPress={closeCard}><Text style={[styles.white, styles.rowText]}>{T("close")}</Text></Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Language dropdown on the map screen: a vertical list above the language button */}
      <Modal visible={langMenu} transparent animationType="fade" onRequestClose={() => setLangMenu(false)}>
        <View style={styles.langModal}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setLangMenu(false)} />
          <View style={[styles.langMenu, { maxHeight: height * 0.68 }]}>
            <ScrollView contentContainerStyle={{ paddingVertical: 4 }}>
              {LANGUAGES.map((l) => {
                const selected = l.code === lang;
                return (
                  <Pressable
                    key={l.code}
                    style={[styles.langOption, selected && styles.langOptionSelected]}
                    onPress={() => changeLanguage(l.code)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.langNative}>{l.native}</Text>
                      <Text style={styles.langEnglish}>{l.english}</Text>
                    </View>
                    {selected && <Text style={styles.langCheck}>✓</Text>}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* End of day / end of walk: "How was your day?" */}
      <Modal visible={checkin} transparent animationType="slide" onRequestClose={() => setCheckin(false)}>
        <View style={styles.shade}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.checkinTitle}>{T("checkin.title")}</Text>
            <Text style={styles.checkinQuestion}>{T("checkin.question")}</Text>
            <Pressable style={styles.moodBtn} onPress={() => chooseMood("good")}>
              <Text style={styles.moodEmoji}>😊</Text>
              <Text style={styles.moodText}>{T("checkin.good")}</Text>
            </Pressable>
            <Pressable style={styles.moodBtn} onPress={() => chooseMood("okay")}>
              <Text style={styles.moodEmoji}>🙂</Text>
              <Text style={styles.moodText}>{T("checkin.okay")}</Text>
            </Pressable>
            <Pressable style={styles.moodBtn} onPress={() => chooseMood("not_good")}>
              <Text style={styles.moodEmoji}>😟</Text>
              <Text style={styles.moodText}>{T("checkin.notGood")}</Text>
            </Pressable>
            <Pressable style={styles.moodLater} onPress={() => setCheckin(false)}>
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
          stepsToday: steps,
          nextStop: next >= 0 ? T(STOPS[next].key) : T("map.wariComplete"),
          days,
        }}
        mood={assistantMood}
        trusted={trusted}
        onSaveTrusted={handleSaveTrusted}
        onClose={() => setAssistantOpen(false)}
      />
    </View>
  );
}

// Styles work like CSS, written as JavaScript objects
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "white" },
  white: { color: "white" },
  circle: { backgroundColor: "white", borderWidth: 3, borderColor: "white" },
  label: { backgroundColor: "white", borderRadius: 10, borderWidth: 2, borderColor: "white", alignItems: "center", justifyContent: "center" },
  labelDone: { backgroundColor: GREEN },
  labelNext: { backgroundColor: SAFFRON, borderColor: INK, borderWidth: 3 },
  labelName: { fontWeight: "bold", color: INK, fontSize: 20 },
  ring: { backgroundColor: SAFFRON, borderColor: "white", borderWidth: 3, borderRadius: 100 },
  top: { position: "absolute", top: (StatusBar.currentHeight || 40) + 8, left: 12, right: 12, backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 20, padding: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  info: { fontSize: 26, color: GREEN },
  topText: { fontSize: 16, fontWeight: "bold", color: INK, textAlign: "center" },
  footer: { position: "absolute", bottom: 8, left: 12, right: 12, alignItems: "center", gap: 8 },
  pill: { backgroundColor: "white", borderWidth: 2, borderColor: GREEN, borderRadius: 40, paddingHorizontal: 20 },
  steps: { fontSize: 36, fontWeight: "bold", color: INK },
  stepNote: { fontSize: 16, fontWeight: "bold", color: INK, paddingVertical: 8 },
  small: { fontSize: 16 },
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
  tabs: { flexDirection: "row", borderTopWidth: 2, borderColor: GREEN, paddingBottom: 24 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8 },
  page: { padding: 18, paddingTop: (StatusBar.currentHeight || 40) + 16, gap: 10 },
  heading: { fontSize: 26, fontWeight: "bold", color: INK, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, borderWidth: 2, borderColor: GREEN, borderRadius: 18, padding: 8 },
  rowName: { flex: 1, fontSize: 19, fontWeight: "bold", color: INK },
  rowText: { fontSize: 19, fontWeight: "bold" },
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0006" },
  sheet: { backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, alignItems: "center", gap: 10, maxHeight: "90%" },
  story: { fontSize: 18, lineHeight: 28, textAlign: "center", color: INK },
  note: { fontSize: 14, textAlign: "center", color: "#666" },
  storyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 2, borderColor: GREEN, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  storyRowActive: { backgroundColor: GREEN },
  storyRowLabel: { fontSize: 18, fontWeight: "bold", color: INK },
  storyRowIcon: { fontSize: 18, fontWeight: "bold", color: GREEN },
  audioBar: { alignSelf: "stretch", height: 8, borderRadius: 4, backgroundColor: "#ddd", overflow: "hidden" },
  audioFill: { height: 8, backgroundColor: GREEN },
  playBtn: { alignSelf: "stretch", alignItems: "center", backgroundColor: SAFFRON, borderWidth: 2, borderColor: INK, borderRadius: 30, padding: 14 },
  playText: { fontSize: 19, fontWeight: "bold", color: INK },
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
});
