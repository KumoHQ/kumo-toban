import { router, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

/**
 * `router.back()` at most once per screen, so a double tap can't also pop the screen underneath.
 * Not once the screen has lost focus: a save that finishes after the user already dismissed it
 * (Android back, iOS swipe) must not pop whatever is showing now.
 * Returns whether this call went back, so what the tap saves is saved once too.
 * A back the screen refused (quick-create asking before it discards a draft) can be tried again.
 */
export function useBackOnce() {
  const gone = useRef(false);
  const left = useRef(false);
  const navigation = useNavigation();
  useEffect(
    () =>
      navigation.addListener("removePrevented", () => {
        gone.current = false;
      }),
    [navigation],
  );
  useFocusEffect(
    useCallback(() => {
      left.current = false;
      return () => {
        left.current = true;
      };
    }, []),
  );
  return useCallback(() => {
    if (gone.current || left.current) return false;
    gone.current = true;
    router.back();
    return true;
  }, []);
}
