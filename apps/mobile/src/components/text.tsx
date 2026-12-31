import { type ComponentProps } from "react";
import { type ColorValue, StyleSheet, Text as NativeText } from "react-native";

import { type Palette, useColors } from "@/lib/colors";

/** Onest, one file a weight (app.config.ts). The files carry the weight, so styles never set `fontWeight`. */
export const fonts = { regular: "Onest-Regular", medium: "Onest-Medium", semibold: "Onest-SemiBold" };

/** The phone's text styles. */
export const type = StyleSheet.create({
  largeTitle: { fontFamily: fonts.semibold, fontSize: 30, lineHeight: 36, letterSpacing: -0.45 },
  title: { fontFamily: fonts.semibold, fontSize: 23, lineHeight: 29, letterSpacing: -0.35 },
  section: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22 },
  row: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 21 },
  rowStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  ui: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20 },
  uiMedium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  uiStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  smallMedium: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  smallStrong: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
});

/**
 * Text in one of the phone's styles; `color` is a palette name, or any colour. `tight` is for bars and
 * fixed columns, which can't make room: like the system's own bars, it stops growing at some text size.
 */
export function Text({
  variant = "ui",
  color = "text",
  tight,
  style,
  ...props
}: ComponentProps<typeof NativeText> & { variant?: keyof typeof type; color?: keyof Palette | (ColorValue & {}); tight?: boolean }) {
  const colors = useColors();
  const value = typeof color === "string" && color in colors ? colors[color as keyof Palette] : (color as ColorValue);
  return <NativeText maxFontSizeMultiplier={tight ? 1.3 : undefined} {...props} style={[type[variant], { color: value }, style]} />;
}
