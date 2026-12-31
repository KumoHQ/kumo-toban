import { useColorScheme } from "react-native";

/**
 * Kumo's colours, the same values as the web's (apps/web/src/tokens.css). What each one is for is in
 * apps/web/DESIGN.md. Yellow (`sun`) means "now" and is never text on a page.
 */
const light = {
  /** The sky around the work: headers, and the page behind the sheet. */
  chrome: "#E4ECF1",
  /** Where the work is. */
  surface: "#FFFFFF",
  sunken: "#F2F6F8",
  raised: "#FFFFFF",
  hover: "#EAF0F4",
  selected: "#FFF4CC",
  text: "#14222B",
  text2: "#465864",
  text3: "#576974",
  line: "#D8E1E7",
  control: "#748692",
  sun: "#FFC629",
  onSun: "#14222B",
  sunInk: "#7A5600",
  sky: "#186599",
  onSky: "#FFFFFF",
  violet: "#7549BE",
  green: "#1C7849",
  onGreen: "#FFFFFF",
  orange: "#AE4A08",
  red: "#BC2C38",
  /** The bar that says what just happened, dark on a light page and light on a dark one; what sits on it, and its button. */
  toast: "#14222B",
  onToast: "#E7EEF2",
  toastAction: "#FFC629",
  /** The picked half of a segmented switch: always lighter than the track it sits in. */
  thumb: "#FFFFFF",
};

export type Palette = typeof light;

const dark: Palette = {
  chrome: "#0D1419",
  surface: "#131C22",
  sunken: "#18232A",
  raised: "#1E2B33",
  hover: "#22303A",
  selected: "#3B3216",
  text: "#E7EEF2",
  text2: "#A9B8C2",
  text3: "#8C9DA8",
  line: "#273640",
  control: "#667A87",
  sun: "#FFC629",
  onSun: "#14222B",
  sunInk: "#FFD565",
  sky: "#74BBF0",
  onSky: "#131C22",
  violet: "#BBA1F2",
  green: "#66CE94",
  onGreen: "#131C22",
  orange: "#F5A062",
  red: "#F68B92",
  toast: "#E7EEF2",
  onToast: "#14222B",
  toastAction: "#7A5600",
  thumb: "#3A4D59",
};

export const palettes = { light, dark };

/** The palette for the phone's light or dark setting; the component re-renders when that changes. */
export function useColors(): Palette {
  return useColorScheme() === "dark" ? dark : light;
}

/** One solid colour a person, with white initials, in both themes; the index is `avatarIndex`'s. */
export const peopleColors = ["#7A4E9E", "#2A7556", "#AD4259", "#4A5DA8", "#86552A", "#2B6B8C", "#56646E"];
