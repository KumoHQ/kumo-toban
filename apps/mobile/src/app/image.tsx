import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { isWebUrl } from "@/lib/links";

/** A picture from a description or comment, full screen: pinch or double-tap to zoom, drag to pan. */
export default function ImageScreen() {
  const { uri, alt } = useLocalSearchParams<{ uri: string; alt?: string }>();
  const insets = useSafeAreaInsets();
  const scale = useSharedValue(1);
  const pinchStart = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  const pinch = usePinchGesture({
    onBegin: () => {
      "worklet";
      pinchStart.set(scale.get());
    },
    onUpdate: (event) => {
      "worklet";
      scale.set(Math.min(Math.max(pinchStart.get() * event.scale, 1), 5));
    },
    onDeactivate: () => {
      "worklet";
      if (scale.get() > 1) return;
      x.set(withTiming(0));
      y.set(withTiming(0));
    },
  });
  // shortcut: panning isn't clamped to the picture's edges; double-tap brings it back.
  const pan = usePanGesture({
    onUpdate: (event) => {
      "worklet";
      if (scale.get() <= 1) return;
      x.set(x.get() + event.changeX);
      y.set(y.get() + event.changeY);
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      "worklet";
      const zoomedIn = scale.get() > 1;
      scale.set(withTiming(zoomedIn ? 1 : 2.5));
      x.set(withTiming(0));
      y.set(withTiming(0));
    },
  });
  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);
  const zoom = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));

  return (
    <View style={styles.screen}>
      {/* Clipped below the bar, so a zoomed picture can't spill over it. */}
      <View style={[styles.stage, { marginTop: insets.top + barHeight }]}>
        {/* A deep link can reach this route from any app: show only http(s) pictures. */}
        {isWebUrl(uri) && (
          <GestureDetector gesture={gesture}>
            <Animated.View style={[styles.zoom, zoom]}>
              <Image source={{ uri }} contentFit="contain" accessible accessibilityLabel={alt ? `Image ${alt}` : "Image"} style={styles.image} />
            </Animated.View>
          </GestureDetector>
        )}
      </View>
      {/* After the picture and raised, so Close always takes the tap. */}
      <View style={[styles.bar, { paddingTop: insets.top, height: insets.top + barHeight }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={() => router.back()}>
          <SymbolView name={{ ios: "xmark.circle.fill", android: "close" }} size={30} tintColor="white" />
        </Pressable>
      </View>
    </View>
  );
}

const barHeight = 44;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "black" },
  stage: { flex: 1, overflow: "hidden" },
  zoom: { flex: 1 },
  image: { flex: 1 },
  bar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1,
    elevation: 1,
    alignItems: "flex-end",
    justifyContent: "center",
    paddingHorizontal: 16,
    backgroundColor: "black",
  },
});
