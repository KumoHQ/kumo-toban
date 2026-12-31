import { ConvexError } from "convex/values";
import { Alert } from "react-native";

import { reportError } from "./crash";

/** Why the server refused a write (a ConvexError's message), else `fallback`: other server errors reach the phone redacted. */
export function errorMessage(error: unknown, fallback = "Check your connection and try again.") {
  return error instanceof ConvexError && typeof error.data === "string" ? error.data : fallback;
}

/** A failed write: an alert saying why, and a crash report unless the server refused it on purpose. */
export function alertError(title: string, error: unknown) {
  reportError(error);
  Alert.alert(title, errorMessage(error));
}
