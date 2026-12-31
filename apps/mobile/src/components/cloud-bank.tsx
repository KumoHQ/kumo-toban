import { StyleSheet, View } from "react-native";

/** Puffs of a bank of clouds across a 402-wide phone: x, how far the centre is above the bank's edge, radius. */
export const frontClouds: PuffAt[] = [
  [-6, 8, 84],
  [84, 34, 82],
  [190, 2, 78],
  [288, 40, 88],
  [398, 4, 86],
];
export const backClouds: PuffAt[] = [
  [30, 40, 96],
  [150, 66, 84],
  [262, 18, 92],
  [372, 70, 100],
];
type PuffAt = [x: number, above: number, radius: number];

/** The width the scene was drawn at; everything in it is scaled by the phone's. */
export const sceneWidth = 402;

/** One puff, placed around the point the bank's edge starts at. */
export function Puff({ puff: [x, above, radius], scale, color }: { puff: PuffAt; scale: number; color: string }) {
  const r = radius * scale;
  return <View style={[styles.puff, { left: x * scale - r, top: -above * scale - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: color }]} />;
}

/** A bank of clouds whose flat edge is `top` down its parent. Whatever is under it covers the puffs' lower halves. */
export function CloudBank({ puffs, top, scale, color }: { puffs: PuffAt[]; top: number; scale: number; color: string }) {
  return (
    <View aria-hidden style={[styles.bank, { top }]}>
      {puffs.map((puff) => (
        <Puff key={puff[0]} puff={puff} scale={scale} color={color} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bank: { position: "absolute", left: 0 },
  puff: { position: "absolute" },
});
