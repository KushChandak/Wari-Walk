// Counts real steps with the phone's step sensor (expo-sensors Pedometer) and
// saves them with AsyncStorage, so the app knows:
//   steps      -> steps walked today (starts again from 0 at midnight)
//   totalSteps -> steps walked on all days (moves the walker along the Wari)
//
// Two sources are combined:
//   - Pedometer.watchStepCount: live steps while the app is open
//   - Pedometer.getStepCountAsync: today's real total from the phone's step
//     history (Google Play Recording API on Android, Core Motion on iOS),
//     which includes steps taken while the app was closed
//
// If step history is not available (old phone / no Play Services), the app
// falls back to counting only while it is open.
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Pedometer } from "expo-sensors";

const DEFAULT_KEY = "wari-walk/steps";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export function useDailySteps(enabled = true, storageKey = DEFAULT_KEY) {
  const [steps, setSteps] = useState(0); // today
  const [totalSteps, setTotalSteps] = useState(0); // all days
  // "checking" -> "counting", or "denied" / "unavailable"
  const [status, setStatus] = useState("checking");
  const [canAskAgain, setCanAskAgain] = useState(true);

  const subscription = useRef(null);
  const alive = useRef(true);
  const day = useRef(today());
  const base = useRef(0); // today's steps at the start of this live subscription
  const offset = useRef(0); // session steps to skip (after midnight or history sync)
  const lastDaily = useRef(0); // last value of today's steps
  const lastSession = useRef(0); // last raw value from watchStepCount
  const total = useRef(0);
  const saveTimer = useRef(null);
  const loaded = useRef(false);
  const recording = useRef(false); // true when step history is available
  const syncing = useRef(false);

  const save = useCallback(() => {
    if (!loaded.current) return; // never overwrite saved steps before they are read
    const data = { date: day.current, todaySteps: lastDaily.current, totalSteps: total.current };
    AsyncStorage.setItem(storageKey, JSON.stringify(data)).catch(() => {});
  }, [storageKey]);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) return;
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      save();
    }, 1000);
  }, [save]);

  // Update today's steps and add any increase to the all-days total
  const applyDaily = useCallback((value) => {
    const daily = Math.max(0, Math.floor(value));
    const added = daily - lastDaily.current;
    if (added > 0) total.current += added;
    lastDaily.current = daily;
    setSteps(daily);
    setTotalSteps(total.current);
    scheduleSave();
  }, [scheduleSave]);

  // If the date changed (midnight passed), today's count starts again from 0
  const checkNewDay = useCallback(() => {
    const now = today();
    if (now === day.current) return;
    day.current = now;
    base.current = 0;
    offset.current = lastSession.current;
    lastDaily.current = 0;
    setSteps(0);
    scheduleSave();
  }, [scheduleSave]);

  // Start listening to live steps. A new subscription counts from 0 again.
  const startWatching = useCallback(() => {
    subscription.current?.remove();
    lastSession.current = 0;
    base.current = lastDaily.current;
    offset.current = 0;
    subscription.current = Pedometer.watchStepCount((result) => {
      lastSession.current = result.steps;
      checkNewDay();
      applyDaily(base.current + (result.steps - offset.current));
    });
  }, [applyDaily, checkNewDay]);

  // Ask the phone for today's real step total (includes steps while the app was closed)
  const syncHistory = useCallback(async () => {
    if (!recording.current || syncing.current) return;
    syncing.current = true;
    try {
      const dayAtStart = day.current;
      const result = await Pedometer.getStepCountAsync(startOfToday(), new Date());
      if (!alive.current) return;
      if (today() !== dayAtStart) {
        // Midnight passed during the query: start the new day cleanly
        checkNewDay();
        return;
      }
      // History can lag a little behind the live sensor, so never go backwards
      const daily = Math.max(lastDaily.current, result.steps || 0);
      applyDaily(daily);
      // Live steps from now on add on top of the history total
      base.current = daily;
      offset.current = lastSession.current;
    } catch (error) {
      // History failed: keep counting live steps only
    } finally {
      syncing.current = false;
    }
  }, [applyDaily, checkNewDay]);

  const start = useCallback(async () => {
    setStatus("checking");
    try {
      // Load saved steps first, so the sensor count is added on top of them
      let reset = false;
      try {
        const raw = await AsyncStorage.getItem(storageKey);
        if (!alive.current) return;
        if (raw) {
          const saved = JSON.parse(raw);
          total.current = saved.totalSteps || 0;
          setTotalSteps(total.current);
          if (saved.date === day.current) {
            base.current = saved.todaySteps || 0;
            lastDaily.current = base.current;
            setSteps(base.current);
          } else {
            base.current = 0;
            lastDaily.current = 0;
            setSteps(0);
            reset = true;
          }
        }
      } catch (error) {
        // Unreadable saved data: start counting from 0
      }
      loaded.current = true;
      if (reset) scheduleSave();

      const available = await Pedometer.isAvailableAsync();
      if (!alive.current) return;
      if (!available) {
        setStatus("unavailable");
        return;
      }

      const permission = await Pedometer.requestPermissionsAsync();
      if (!alive.current) return;
      setCanAskAgain(permission.canAskAgain);
      if (!permission.granted) {
        setStatus("denied");
        return;
      }

      // Turn on background step recording (Android Play Services Recording API).
      // Keep it subscribed: unsubscribing resets the recorded history.
      let canRecord = false;
      try {
        canRecord = await Pedometer.isRecordingAvailableAsync();
        if (canRecord) await Pedometer.subscribeRecordingAsync();
      } catch (error) {
        canRecord = false;
      }
      if (!alive.current) return;
      recording.current = canRecord;

      startWatching();
      setStatus("counting");

      // Pull today's real total (includes steps taken while the app was closed)
      if (canRecord) syncHistory();
    } catch (error) {
      if (alive.current) setStatus("unavailable");
    }
  }, [scheduleSave, startWatching, syncHistory, storageKey]);

  // Clear this pilgrimage's saved steps and start counting again from 0.
  const reset = useCallback(async () => {
    try {
      await AsyncStorage.removeItem(storageKey);
    } catch (error) {
      // ignore storage errors
    }
    total.current = 0;
    lastDaily.current = 0;
    base.current = 0;
    offset.current = 0;
    lastSession.current = 0;
    syncing.current = false;
    loaded.current = true;
    setSteps(0);
    setTotalSteps(0);
    if (status === "counting") {
      startWatching();
      syncHistory();
    }
  }, [storageKey, status, startWatching, syncHistory]);

  useEffect(() => {
    if (!enabled) return;
    alive.current = true;
    start();
    return () => {
      alive.current = false;
      subscription.current?.remove();
      subscription.current = null;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = null;
      save();
    };
  }, [enabled, start, save]);

  // On return to the foreground: check the date, restart live counting from 0,
  // and pull today's real total from step history. Save when going to background.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        checkNewDay();
        if (status === "counting") {
          startWatching();
          syncHistory();
        }
      } else {
        save();
      }
    });
    return () => sub.remove();
  }, [checkNewDay, startWatching, syncHistory, save, status]);

  return { steps, totalSteps, status, canAskAgain, retry: start, reset };
}
