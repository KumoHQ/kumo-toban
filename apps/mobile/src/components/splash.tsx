import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, useColorScheme, View } from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

import { Logo, logoTile, puffs } from "@/components/cloud";
import { backClouds, CloudBank, frontClouds, Puff, sceneWidth } from "@/components/cloud-bank";
import { signInScene } from "@/components/sign-in-screen";
import { useColors } from "@/lib/colors";
import { between, end, frameAt, hold, type Landing, markSize } from "@/lib/splash-timeline";

/** The colours only the splash has; the first two are the native splash's (app.config.ts). */
const palettes = {
  light: { field: "#FFC629", mark: "#14222B", markInSky: "#14222B", sky: "#B9D5E5", back: "#F0F6FA" },
  dark: { field: "#0D1419", mark: "#FFC629", markInSky: "#E7EEF2", sky: "#1C4055", back: "#1B2A34" },
};

/** Where the header puts the + and the logo in the workspace pill, and the Inbox its sheet, below the status bar. */
const header = Platform.select({
  ios: { middle: 22, plusFromRight: 42, logoX: 45, sheet: 158 },
  default: { middle: 28, plusFromRight: 38, logoX: 37.5, sheet: 158 },
});

const cloudInLogo = markSize.width / logoTile.size;

type Frame = SharedValue<ReturnType<typeof frameAt>>;

/**
 * The animated splash, once a launch: the cloud from the app's icon hops, the yellow around it shrinks
 * into a sun over a bank of clouds, and then the sun lands on the + button while the clouds settle into
 * the page. It covers the app until `ready`, which it waits for with the clouds drifting. With Reduce
 * Motion on it only fades out.
 */
export function Splash({ ready, signedIn, onDone }: { ready: boolean; signedIn: boolean; onDone: () => void }) {
  const isDark = useColorScheme() === "dark";
  const colors = useColors();
  const palette = palettes[isDark ? "dark" : "light"];
  const { width, height } = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  const clock = useSharedValue(0);
  const fade = useSharedValue(1);
  const [waiting, setWaiting] = useState(false);

  const s = width / sceneWidth;
  const signInEdge = Math.min(signInScene.edge * s, height * 0.42);
  const landing: Landing = signedIn
    ? {
        sun: { x: width - header.plusFromRight, y: insets.top + header.middle, r: 22 },
        mark: { x: header.logoX, y: insets.top + header.middle, width: 26 * cloudInLogo },
        edge: insets.top + header.sheet,
        keepsClouds: false,
      }
    : {
        sun: { x: signInScene.sun.x * s, y: signInEdge - (signInScene.edge - signInScene.sun.y) * s, r: signInScene.sun.r * s },
        mark: { x: signInScene.logo.x + signInScene.logo.size / 2, y: insets.top + 12 + signInScene.logo.size / 2, width: signInScene.logo.size * cloudInLogo },
        edge: signInEdge,
        keepsClouds: true,
      };

  function start() {
    // The native splash shows this same first frame, so nothing is seen to change.
    SplashScreen.hide();
    if (reduced) return setWaiting(true);
    clock.set(withTiming(120, { duration: 120_000, easing: Easing.linear }));
    t.set(withTiming(hold, { duration: hold * 1000, easing: Easing.linear }, (finished) => finished && scheduleOnRN(setWaiting, true)));
  }

  useEffect(() => {
    if (!waiting || !ready) return;
    const done = (finished?: boolean) => {
      "worklet";
      if (finished) scheduleOnRN(onDone);
    };
    if (reduced) fade.set(withTiming(0, { duration: 200, reduceMotion: ReduceMotion.Never }, done));
    else t.set(withTiming(end, { duration: (end - hold) * 1000, easing: Easing.linear }, done));
  }, [waiting, ready, reduced, fade, t, onDone]);

  const frame = useDerivedValue(() => frameAt(t.get(), clock.get(), { width, height, isDark, landing }));
  const cover = Math.hypot(width, height);
  const whole = useAnimatedStyle(() => ({ opacity: frame.get().opacity * fade.get() }));
  const skyTop = useAnimatedStyle(() => ({ opacity: frame.get().skyTop }));
  const field = useAnimatedStyle(() => ({ opacity: frame.get().field }));
  const sun = useAnimatedStyle(() => {
    const { x, y, r } = frame.get().sun;
    return { transform: [{ translateX: x }, { translateY: y }, { scale: r / (cover / 2) }] };
  });
  const back = useAnimatedStyle(() => ({ transform: [{ translateX: frame.get().back.x }, { translateY: frame.get().back.y }] }));
  const front = useAnimatedStyle(() => ({ transform: [{ translateX: frame.get().front.x }, { translateY: frame.get().front.y }] }));
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: frame.get().edge }] }));
  const mark = useAnimatedStyle(() => {
    const { x, y, scale } = frame.get().mark;
    return { transform: [{ translateX: x }, { translateY: y }, { scale }] };
  });
  // The cloud arrives as the logo.
  const logo = useAnimatedStyle(() => ({ opacity: between(t.get(), 1.62, 1.84) }));
  const plus = useAnimatedStyle(() => {
    const { sun, plus } = frame.get();
    return {
      opacity: signedIn ? between(plus, 0, 0.6) : 0,
      transform: [{ translateX: sun.x }, { translateY: sun.y }, { rotate: `${(plus - 1) * 90}deg` }, { scale: 0.4 + 0.6 * plus }],
    };
  });
  const markColor = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(between(t.get(), 0.42, 0.68), [0, 1], [palette.mark, palette.markInSky]) }));

  return (
    <Animated.View
      testID="splash"
      aria-hidden
      onLayout={start}
      style={[StyleSheet.absoluteFill, styles.scene, { backgroundColor: colors.chrome }, whole]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, skyTop]}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={palette.sky} />
              <Stop offset="1" stopColor={colors.chrome} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#sky)" />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: palette.field }, field]} />
      {/* Drawn at its largest and scaled down, so its edge stays sharp. */}
      <Animated.View
        style={[styles.origin, { width: cover, height: cover, margin: -cover / 2, borderRadius: cover / 2, backgroundColor: colors.sun }, sun]}
      />
      <Animated.View style={[styles.origin, back]}>
        <CloudBank puffs={backClouds} top={0} scale={s} color={palette.back} />
        <View style={[styles.origin, { left: -width, width: width * 3, height, backgroundColor: palette.back }]} />
      </Animated.View>
      <Animated.View style={[styles.origin, front]}>
        {frontClouds.map((puff, i) => (
          <LatePuff key={puff[0]} frame={frame} index={i}>
            <Puff puff={puff} scale={s} color={colors.surface} />
          </LatePuff>
        ))}
      </Animated.View>
      <Animated.View style={[styles.origin, styles.sheet, { width, height, backgroundColor: colors.surface }, !signedIn && styles.flat, sheet]} />
      <Animated.View style={[styles.origin, styles.mark, mark]}>
        {puffs.map((puff, i) => (
          <HoppingPuff key={puff.x} puff={puff} frame={frame} index={i} color={markColor} />
        ))}
        <Animated.View style={[styles.base, markColor]} />
        <Animated.View style={[styles.origin, { left: logoTile.left, top: logoTile.top }, logo]}>
          <Logo size={logoTile.size} />
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.origin, plus]}>
        <View style={[styles.stroke, { backgroundColor: colors.onSun }]} />
        <View style={[styles.stroke, styles.upright, { backgroundColor: colors.onSun }]} />
      </Animated.View>
    </Animated.View>
  );
}

function LatePuff({ frame, index, children }: { frame: Frame; index: number; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: frame.get().late[index]! }] }));
  return <Animated.View style={[styles.origin, style]}>{children}</Animated.View>;
}

function HoppingPuff({ puff: { x, y, r }, frame, index, color }: { puff: (typeof puffs)[number]; frame: Frame; index: number; color: ReturnType<typeof useAnimatedStyle> }) {
  const style = useAnimatedStyle(() => {
    const scale = frame.get().hops[index]!;
    // It grows upwards from the cloud's flat bottom.
    return { transform: [{ translateY: r * (1 - scale) }, { scale }] };
  });
  return (
    <Animated.View
      style={[styles.origin, { left: x - r - markLeft, top: y - r - markTop, width: r * 2, height: r * 2, borderRadius: r }, color, style]}
    />
  );
}

// The cloud's drawing starts here (components/cloud.tsx).
const markLeft = 25;
const markTop = 4;

const styles = StyleSheet.create({
  scene: { overflow: "hidden", zIndex: 1 },
  /** Placed by its transform, from the top left corner. */
  origin: { position: "absolute", left: 0, top: 0 },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderCurve: "continuous" },
  flat: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  mark: { ...markSize, marginLeft: -markSize.width / 2, marginTop: -markSize.height / 2 },
  base: { position: "absolute", left: 55 - markLeft, top: 50 - markTop, width: 84, height: 40 },
  stroke: { position: "absolute", left: -8, top: -1.25, width: 16, height: 2.5, borderRadius: 1.25 },
  upright: { transform: [{ rotate: "90deg" }] },
});
