import type { ColorValue } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";

/** The cloud mark: three puffs on a flat bottom, 141 by 86. */
export const puffs = [
  { x: 55, y: 60, r: 30 },
  { x: 98, y: 42, r: 38 },
  { x: 139, y: 63, r: 27 },
];

export function Cloud({ width, color }: { width: number; color: ColorValue }) {
  return (
    <Svg aria-hidden width={width} height={(width * 86) / 141} viewBox="25 4 141 86" fill={color}>
      {puffs.map(({ x, y, r }) => (
        <Circle key={x} cx={x} cy={y} r={r} />
      ))}
      <Rect x={55} y={50} width={84} height={40} />
    </Svg>
  );
}

/** The logo's side, where the cloud is 141 wide, and how far its corner is from the cloud's. */
export const logoTile = { size: 222.8, left: -40.9, top: -67.6 };

/** Kumo's logo: the app's icon (assets/icon.png), the same in both themes. */
export function Logo({ size }: { size: number }) {
  return (
    <Svg aria-hidden width={size} height={size} viewBox="-15.9 -63.6 222.8 222.8" fill="#14222B">
      <Defs>
        <LinearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFD456" />
          <Stop offset="1" stopColor="#FFBC0A" />
        </LinearGradient>
      </Defs>
      <Rect x={-15.9} y={-63.6} width={222.8} height={222.8} rx={50} fill="url(#sun)" />
      {puffs.map(({ x, y, r }) => (
        <Circle key={x} cx={x} cy={y} r={r} />
      ))}
      <Rect x={55} y={50} width={84} height={40} />
    </Svg>
  );
}
