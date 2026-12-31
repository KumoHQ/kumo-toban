import * as WebBrowser from "expo-web-browser";
import { Alert } from "react-native";

/** Only http(s) URLs come from stored content into a browser, image or player. */
export function isWebUrl(url: string | null | undefined): url is string {
  return !!url && /^https?:\/\//i.test(url);
}

/**
 * Opens an http(s) URL in the in-app browser. Anything else (javascript:, mailto:, app schemes)
 * is ignored, so stored HTML can't run code or launch other apps. Says whether it opened.
 */
export function openLink(url: string | null | undefined) {
  if (!isWebUrl(url)) return false;
  WebBrowser.openBrowserAsync(url).catch(() => Alert.alert("Couldn't open the link", "Check your connection and try again."));
  return true;
}
