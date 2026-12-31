import { frontClouds, sceneWidth } from "@/components/cloud-bank";

/**
 * The animated splash as one timeline, in seconds. At 0 it is exactly the picture the phone shows by
 * itself while the app starts (app.config.ts). It can wait at `hold` for as long as the app needs.
 */
export const hold = 1.3;
export const end = 2.1;

const sceneHeight = 874;
/** The cloud's own size (components/cloud.tsx), and how wide the native splash draws it. */
export const markSize = { width: 141, height: 86 };
export const markWidth = 152;
const sunRadius = 86;

/** Where the sun, the mark and the clouds end up on the page that follows. */
export type Landing = {
  sun: { x: number; y: number; r: number };
  /** Its centre and its width. */
  mark: { x: number; y: number; width: number };
  /** The top of the sheet, or of the bank of clouds. */
  edge: number;
  /** Whether the clouds sink into the sheet or stay. */
  keepsClouds: boolean;
};

const clamp = (value: number) => {
  "worklet";
  return Math.min(1, Math.max(0, value));
};
const lerp = (from: number, to: number, p: number) => {
  "worklet";
  return from + (to - from) * p;
};
/** How far `t` is from `a` to `b`, 0 to 1. */
export const between = (t: number, a: number, b: number) => {
  "worklet";
  return clamp((t - a) / (b - a));
};
const outQuint = (p: number) => {
  "worklet";
  return 1 - (1 - p) ** 5;
};
const inOut = (p: number) => {
  "worklet";
  return p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
};
const outBack = (p: number, s: number) => {
  "worklet";
  return 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2;
};
const spring = (p: number) => {
  "worklet";
  return p >= 1 ? 1 : 1 - Math.exp(-5.5 * p) * Math.cos(1.6 * Math.PI * p);
};

/** Everything's place at `t`. `clock` is the time that never waits: the clouds keep drifting by it. */
export function frameAt(t: number, clock: number, { width, height, isDark, landing }: { width: number; height: number; isDark: boolean; landing: Landing }) {
  "worklet";
  const s = width / sceneWidth;
  const v = height / sceneHeight;
  // `open`: the sky opens. `land`: it becomes the page.
  const open = inOut(between(t, 0.56, 1.12));
  const land = inOut(between(t, 1.34, 1.88));

  // By day the yellow field shrinks into the sun; by night the sun grows out of the dark.
  const cover = Math.hypot(width / 2, height / 2) * 1.05;
  const sun = isDark
    ? { x: lerp(214, 250, open) * s, y: lerp(420, 322, open) * v, r: sunRadius * s * spring(between(t, 0.58, 1.3)) }
    : { x: lerp(201, 250, open) * s, y: lerp(437, 322, open) * v, r: t < 0.56 ? cover : lerp(cover, sunRadius * s, outBack(between(t, 0.56, 1.16), 0.9)) };
  if (land > 0) {
    // Over the top of an arc, down to its place.
    const u = 1 - land;
    const top = { x: Math.max(landing.sun.x, 356 * s) - 8 * s, y: 300 * v };
    sun.x = u * u * sun.x + 2 * u * land * top.x + land * land * landing.sun.x;
    sun.y = u * u * sun.y + 2 * u * land * top.y + land * land * landing.sun.y;
    sun.r = lerp(sunRadius * s, landing.sun.r, land) + 3.2 * Math.sin(Math.PI * between(t, 1.8, 2.04));
  }

  const drift = Math.max(0, clock - 0.6) * 9 * (1 - land);
  const edge = lerp(lerp(1100, 652, outQuint(between(t, 0.68, 1.5))) * v, landing.edge, land);
  const backEdge = lerp(lerp(1090, 560, outQuint(between(t, 0.58, 1.4))) * v, landing.edge + 190 * s, land);

  return {
    /** The flat first picture, under everything but the mark. */
    field: isDark ? 1 - between(t, 0.56, 1) : t < 0.56 ? 1 : 0,
    skyTop: 1 - between(t, 1.3, 1.66),
    sun,
    edge,
    front: { x: drift * 0.6, y: edge + (landing.keepsClouds ? 0 : land * 134 * s) },
    /** Each front cloud comes up a little after the one before it. */
    late: frontClouds.map((_, i) => (1 - outQuint(between(t, 0.68 + i * 0.05, 1.45 + i * 0.05))) * 70 * s),
    back: { x: -drift, y: backEdge },
    mark: {
      x: lerp(width / 2, landing.mark.x, land),
      y: lerp(lerp(height / 2, 382 * v, open), landing.mark.y, land) - 26 * Math.sin(Math.PI * land),
      scale: lerp(lerp(markWidth, 150, open), landing.mark.width, land) / markSize.width,
    },
    /** The cloud's three puffs hop one after another, each on its own bottom. */
    hops: [0, 1, 2].map((i) => {
      const p = between(t, 0.06 + i * 0.12, 0.5 + i * 0.12);
      return 1 + 0.19 * Math.sin(Math.PI * p ** 0.7) * (1 - p * 0.35);
    }),
    plus: outBack(between(t, 1.72, 1.96), 1.5),
    /** The whole picture, as the page under it takes over. */
    opacity: 1 - between(t, 1.86, end),
  };
}
