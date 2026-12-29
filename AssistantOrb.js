// The assistant's orb: a japa-mala ring of 27 beads around a deep-green disc.
// Built from plain Views and Animated transforms (no images, no gradients, no native modules).
// Based on Kush's MalaOrb design (orb-preview.html).
// state: "idle" | "listening" | "thinking" | "speaking"
import { useEffect, useRef } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";

const USE_NATIVE = Platform.OS !== "web";
const BASE = 280, BEADS = 27, RING_R = BASE / 2 - 12, BEAD = 15;
const GREEN = "#17493A", SAFFRON = "#E8751A", BEAD_COLOR = "#8A5A36";

// Position of bead i on the ring, in base units (280 x 280)
function beadPos(i, d) {
  const a = (i / BEADS) * 2 * Math.PI - Math.PI / 2;
  return {
    left: BASE / 2 + RING_R * Math.cos(a) - d / 2,
    top: BASE / 2 + RING_R * Math.sin(a) - d / 2,
  };
}

export default function AssistantOrb({ size = 128, state = "idle", animated = true }) {
  const k = size / BASE;
  const pulse = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const bars = useRef([0, 1, 2, 3, 4].map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (!animated) return;
    const loops = [];
    const timers = [];

    if (state === "listening") {
      pulse.setValue(0);
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1, duration: 450, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE }),
          Animated.timing(pulse, { toValue: 0, duration: 450, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE }),
        ])
      );
      anim.start();
      loops.push(anim);
    } else {
      pulse.setValue(0);
    }

    if (state === "thinking") {
      spin.setValue(0);
      const anim = Animated.loop(
        Animated.timing(spin, { toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: USE_NATIVE })
      );
      anim.start();
      loops.push(anim);
    } else {
      spin.setValue(0);
    }

    if (state === "speaking") {
      bars.forEach((v, i) => {
        v.setValue(0);
        const start = () => {
          const anim = Animated.loop(
            Animated.sequence([
              Animated.timing(v, { toValue: 1, duration: 450, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE }),
              Animated.timing(v, { toValue: 0, duration: 450, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE }),
            ])
          );
          anim.start();
          loops.push(anim);
        };
        if (i === 0) start();
        else timers.push(setTimeout(start, i * 120));
      });
    } else {
      bars.forEach((v) => v.setValue(0));
    }

    return () => {
      timers.forEach(clearTimeout);
      loops.forEach((a) => a.stop());
    };
  }, [state, animated]);

  const listening = state === "listening";
  const pulseScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  const spinDeg = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const beadSize = BEAD * k;
  const ringStyle = { position: "absolute", width: size, height: size };

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      {/* 27 prayer beads around the disc */}
      <Animated.View style={[ringStyle, { transform: [{ scale: listening ? pulseScale : 1 }] }]}>
        {Array.from({ length: BEADS }, (_, i) => {
          const p = beadPos(i, BEAD);
          return (
            <View
              key={i}
              style={{
                position: "absolute",
                left: p.left * k,
                top: p.top * k,
                width: beadSize,
                height: beadSize,
                borderRadius: beadSize / 2,
                backgroundColor: listening ? SAFFRON : BEAD_COLOR,
              }}
            />
          );
        })}
      </Animated.View>

      {/* thinking: one saffron bead circles the mala */}
      {state === "thinking" && (
        <Animated.View style={[ringStyle, { transform: [{ rotate: spinDeg }] }]}>
          <View
            style={{
              position: "absolute",
              left: (BASE / 2 - 12) * k,
              top: (BASE / 2 - RING_R - 12) * k,
              width: 24 * k,
              height: 24 * k,
              borderRadius: 12 * k,
              backgroundColor: SAFFRON,
            }}
          />
        </Animated.View>
      )}

      {/* deep green disc */}
      <View
        style={{
          width: 210 * k,
          height: 210 * k,
          borderRadius: 105 * k,
          backgroundColor: GREEN,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {listening ? (
          <View style={{ width: 60 * k, height: 60 * k, borderRadius: 12 * k, backgroundColor: "#fff" }} />
        ) : state === "speaking" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 * k }}>
            {[36, 66, 92, 66, 36].map((h, i) => (
              <Animated.View
                key={i}
                style={{
                  width: 14 * k,
                  height: h * k,
                  borderRadius: 7 * k,
                  backgroundColor: "#fff",
                  transform: [
                    { scaleY: bars[i].interpolate({ inputRange: [0, 1], outputRange: [1, 0.45] }) },
                  ],
                }}
              />
            ))}
          </View>
        ) : (
          /* microphone: capsule + U holder + stem + base */
          <View style={{ alignItems: "center" }}>
            <View style={{ width: 46 * k, height: 76 * k, borderRadius: 23 * k, backgroundColor: "#fff" }} />
            <View
              style={{
                width: 76 * k,
                height: 40 * k,
                marginTop: -30 * k,
                borderWidth: 8 * k,
                borderTopWidth: 0,
                borderColor: "#fff",
                borderBottomLeftRadius: 38 * k,
                borderBottomRightRadius: 38 * k,
              }}
            />
            <View style={{ width: 8 * k, height: 18 * k, borderRadius: 4 * k, backgroundColor: "#fff" }} />
            <View style={{ width: 44 * k, height: 8 * k, borderRadius: 4 * k, backgroundColor: "#fff" }} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center" },
});
