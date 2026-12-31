import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useVideoPlayer, VideoView } from "expo-video";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { isWebUrl } from "@/lib/links";

/** The one video player: comments show poster tiles, and a tap opens this screen. */
export default function VideoScreen() {
  const { uri } = useLocalSearchParams<{ uri: string }>();
  const insets = useSafeAreaInsets();
  // A deep link can reach this route from any app: play only http(s) sources.
  const source = isWebUrl(uri) ? uri : null;
  const player = useVideoPlayer(source, (player) => player.play());
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Its own bar, so it never covers the player's controls. */}
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={() => router.back()}>
          <SymbolView name={{ ios: "xmark.circle.fill", android: "close" }} size={30} tintColor="white" />
        </Pressable>
      </View>
      {source && <VideoView player={player} nativeControls contentFit="contain" style={styles.video} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "black" },
  bar: { height: 44, alignItems: "flex-end", justifyContent: "center", paddingHorizontal: 16 },
  video: { flex: 1 },
});
