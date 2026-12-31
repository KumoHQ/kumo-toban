import type { Person } from "@kumo-toban/backend/convex/lib/crew";
import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

/** What just happened to an issue, and the way back. Shown on that issue's screen. */
type Toast = { issueId: string; text: string; person?: Person; undo: () => void };

const shownFor = 6_000;
let toast: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: Toast | null) {
  clearTimeout(timer);
  toast = next;
  if (next) timer = setTimeout(hideToast, shownFor);
  for (const listener of listeners) listener();
}

export function showToast(next: Toast) {
  set(next);
  AccessibilityInfo.announceForAccessibility(next.text);
}
export const hideToast = () => set(null);

/** The toast to show on this issue's screen. It outlives the sheet that caused it, so it isn't React state. */
export function useToast(issueId: string) {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toast,
  );
  return current?.issueId === issueId ? current : null;
}
