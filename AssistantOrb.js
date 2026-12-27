// The assistant's living orb: a glossy 3D-looking sphere built from layered
// soft circles and Animated transforms (no images, no gradients, no native modules).
// state: "idle" | "listening" | "thinking" | "speaking"
import { useEffect, useRef } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";

const USE_NATIVE = Platform.OS !== "web";
const GREEN = "#1E5B43";

const SPEEDS = {
  idle: { breathe: 2800, orbit: 8000, spin: 16000 },
  listening: { breathe: 650, orbit: 1700, spin: 2600 },
  thinking: { breathe: 1100, orbit: 2600, spin: 1300 },
  speaking: { breathe: 520, orbit: 2200, spin: 3600 },
};

// A soft-edged colour blob: many concentric circles with a small opacity each
// fade out towards the edge, which looks like a smooth gradient without any
// gradient library.
const BLOB_LAYERS = 10;
function SoftBlob({ size, color, opacity = 1 }) {
  const layers = [];
  for (let i = 0; i < BLOB_LAYERS; i++) {
    const d = size * (1 - (i / BLOB_LAYERS) * 0.72);
    layers.push(
      <View
        key={i}
        style={{ position: "absolute", width: d, height: d, borderRadius: d / 2, backgroundColor: color, opacity: opacity * 0.18 }}
      />
    );
  }
  return <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>{layers}</View>;
}

export default function AssistantOrb({ size = 128, state = "idle", animated = true }) {
  const breathe = useRef(new Animated.Value(0)).current;
  const orbit = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const spin2 = useRef(new Animated.Value(0)).current;
  const rippleA = useRef(new Animated.Value(0)).current;
  const rippleB = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animated) return;
    const speed = SPEEDS[state] || SPEEDS.idle;
    const loops = [];

    const pingPong = (value, duration) => {
      value.setValue(0);
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(value, { toValue: 1, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE }),
          Animated.timing(value, { toValue: 0, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE }),
        ])
      );
      anim.start();
      loops.push(anim);
    };

    const spinLoop = (value, duration) => {
      value.setValue(0);
      const anim = Animated.loop(
        Animated.timing(value, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: USE_NATIVE })
      );
      anim.start();
      loops.push(anim);
    };

    pingPong(breathe, speed.breathe);
    spinLoop(orbit, speed.orbit);
    spinLoop(spin, speed.spin);
    spinLoop(spin2, Math.round(speed.spin * 1.35));

    if (state === "listening") {
      const ripple = (value, delay) => {
        value.setValue(0);
        const anim = Animated.loop(
          Animated.sequence([
            Animated.delay(delay),
            Animated.timing(value, { toValue: 1, duration: 1500, easing: Easing.out(Easing.ease), useNativeDriver: USE_NATIVE }),
          ])
        );
        anim.start();
        loops.push(anim);
      };
      ripple(rippleA, 0);
      ripple(rippleB, 750);
    } else {
      rippleA.setValue(0);
      rippleB.setValue(0);
    }

    return () => loops.forEach((a) => a.stop());
  }, [state, animated]);

  const maxScale = state === "listening" ? 1.06 : state === "thinking" ? 1.035 : state === "speaking" ? 1.05 : 1.03;
  const orbScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, maxScale] });
  const haloScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
  const spinDeg = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const spin2Deg = spin2.interpolate({ inputRange: [0, 1], outputRange: ["360deg", "0deg"] });
  const orbitX = orbit.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, size * 0.28, 0, -size * 0.28, 0],
  });
  const orbitY = orbit.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [-size * 0.28, 0, size * 0.28, 0, -size * 0.28],
  });
  const rippleOpacity = (v) => v.interpolate({ inputRange: [0, 0.02, 1], outputRange: [0, 0.4, 0] });
  const rippleScale = (v) => v.interpolate({ inputRange: [0, 0.02, 1], outputRange: [1, 1, 1.55] });

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      {/* soft halo */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.abs,
          {
            width: size * 1.18,
            height: size * 1.18,
            borderRadius: size * 0.59,
            backgroundColor: "rgba(30,91,67,0.08)",
            transform: [{ scale: haloScale }],
          },
        ]}
      />

      {/* listening ripples */}
      {state === "listening" && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.ripple,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                opacity: rippleOpacity(rippleA),
                transform: [{ scale: rippleScale(rippleA) }],
              },
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.ripple,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                opacity: rippleOpacity(rippleB),
                transform: [{ scale: rippleScale(rippleB) }],
              },
            ]}
          />
        </>
      )}

      {/* the orb */}
      <Animated.View
        style={[
          styles.orb,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            transform: [{ scale: orbScale }],
          },
        ]}
      >
        {/* layer 1: main colour blobs + dark shade */}
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spinDeg }] }]}>
          <View style={{ position: "absolute", top: -size * 0.28, left: -size * 0.24 }}>
            <SoftBlob size={size * 1.0} color="#3FA477" opacity={0.95} />
          </View>
          <View style={{ position: "absolute", bottom: -size * 0.2, right: -size * 0.14 }}>
            <SoftBlob size={size * 0.64} color="#FFB347" opacity={0.46} />
          </View>
          <View style={{ position: "absolute", bottom: -size * 0.02, left: -size * 0.06 }}>
            <SoftBlob size={size * 0.56} color="#8FE3BE" opacity={0.48} />
          </View>
          <View style={{ position: "absolute", bottom: -size * 0.38, right: -size * 0.32 }}>
            <SoftBlob size={size * 0.96} color="#08251A" opacity={0.55} />
          </View>
        </Animated.View>

        {/* layer 2: counter-rotating mist for a liquid, living look */}
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spin2Deg }] }]}>
          <View style={{ position: "absolute", top: -size * 0.16, right: -size * 0.14 }}>
            <SoftBlob size={size * 0.56} color="#A7F0D0" opacity={0.32} />
          </View>
          <View style={{ position: "absolute", bottom: -size * 0.08, left: -size * 0.12 }}>
            <SoftBlob size={size * 0.5} color="#FFFFFF" opacity={0.14} />
          </View>
        </Animated.View>

        {/* orbiting soft highlight */}
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Animated.View
            style={{
              width: size * 0.44,
              height: size * 0.44,
              transform: [{ translateX: orbitX }, { translateY: orbitY }],
            }}
          >
            <SoftBlob size={size * 0.44} color="#FFFFFF" opacity={0.38} />
          </Animated.View>
        </View>

        {/* glossy specular highlights (top-left) */}
        <View
          style={[
            styles.blob,
            {
              width: size * 0.4,
              height: size * 0.22,
              borderRadius: size * 0.2,
              backgroundColor: "rgba(255,255,255,0.2)",
              top: size * 0.1,
              left: size * 0.13,
              transform: [{ rotate: "-28deg" }],
            },
          ]}
        />
        <View
          style={[
            styles.blob,
            {
              width: size * 0.19,
              height: size * 0.085,
              borderRadius: size * 0.085,
              backgroundColor: "rgba(255,255,255,0.72)",
              top: size * 0.095,
              left: size * 0.16,
              transform: [{ rotate: "-28deg" }],
            },
          ]}
        />
        <View
          style={[
            styles.blob,
            {
              width: size * 0.045,
              height: size * 0.045,
              borderRadius: size * 0.0225,
              backgroundColor: "rgba(255,255,255,0.85)",
              top: size * 0.085,
              left: size * 0.36,
            },
          ]}
        />

        {/* top rim crescent */}
        <View
          style={[
            styles.blob,
            {
              width: size * 0.56,
              height: size * 0.1,
              borderRadius: size * 0.1,
              backgroundColor: "rgba(255,255,255,0.2)",
              top: size * 0.045,
              left: size * 0.22,
              transform: [{ rotate: "-6deg" }],
            },
          ]}
        />

        {/* bounce light on the lower-right edge */}
        <View
          style={[
            styles.blob,
            {
              width: size * 0.42,
              height: size * 0.1,
              borderRadius: size * 0.1,
              backgroundColor: "rgba(255,255,255,0.16)",
              bottom: size * 0.075,
              right: size * 0.12,
              transform: [{ rotate: "-25deg" }],
            },
          ]}
        />

        {/* dark vignette at the edge gives the sphere depth */}
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: size / 2,
              borderWidth: size * 0.075,
              borderColor: "rgba(6,26,18,0.3)",
            },
          ]}
        />

        {/* thin rim light */}
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: size / 2,
              borderWidth: Math.max(1, size * 0.012),
              borderColor: "rgba(255,255,255,0.28)",
            },
          ]}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center" },
  abs: { position: "absolute" },
  center: { alignItems: "center", justifyContent: "center" },
  blob: { position: "absolute" },
  ripple: { position: "absolute", borderWidth: 2, borderColor: GREEN },
  orb: {
    backgroundColor: "#15503A",
    overflow: "hidden",
    elevation: 10,
    shadowColor: "#0E3A29",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
  },
});
