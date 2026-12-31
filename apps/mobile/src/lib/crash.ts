import * as Sentry from "@sentry/react-native";
import type { ErrorEvent } from "@sentry/react-native";
import { ConvexError } from "convex/values";

// Crash and error reports: the Sentry SDK,
// sending to the self-hosted Bugsink, errors only. No tracing, sessions, replays, profiling or
// breadcrumbs. Native crashes skip `beforeSend`, so breadcrumbs are turned off at the source
// (`maxBreadcrumbs` reaches the iOS and Android SDKs too).

let enabled = false;

/**
 * Starts crash reporting with the app's DSN. Unset sends nothing, and so does a dev build: its errors
 * show on screen. Call once at module scope.
 */
export function configureCrashReporting(dsn: string | undefined) {
  if (!dsn || __DEV__ || enabled) return;
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    enableAutoSessionTracking: false,
    enableAppStartTracking: false,
    enableNativeFramesTracking: false,
    enableStallTracking: false,
    enableUserInteractionTracing: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    maxBreadcrumbs: 0,
    beforeSend: scrubEvent,
  });
  enabled = true;
}

/** Whether crash reporting is on for this build. */
export const crashReportingEnabled = () => enabled;

/** Reports a handled error. Not a ConvexError: the server refused on purpose, and the person saw why. */
export function reportError(error: unknown) {
  if (enabled && !(error instanceof ConvexError)) Sentry.captureException(error);
}

/** Sends a handled test error, to check reports and source maps; false when reporting is off. */
export function sendTestError() {
  if (!enabled) return false;
  Sentry.captureException(new Error("Kumo test error"));
  return true;
}

// A quoted value in an error message is data, not code: Convex dev deployments echo the argument
// that failed validation (`Value: "Ada"`).
const QUOTED = /"(?:[^"\\]|\\.)*"/g;

/**
 * `beforeSend`: no personal data or user content in a report. Strips the user, request, extras,
 * server and device name, breadcrumbs, and quoted values in messages.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  delete event.request;
  delete event.extra;
  delete event.server_name;
  delete event.breadcrumbs;
  if (event.contexts?.device) delete event.contexts.device.name;
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = exception.value.replace(QUOTED, '"…"');
  }
  // A thrown or rejected string, not an Error, arrives as the message.
  if (event.message) event.message = event.message.replace(QUOTED, '"…"');
  if (event.logentry?.message) event.logentry.message = event.logentry.message.replace(QUOTED, '"…"');
  return event;
}
