import { env } from "@kumo-toban/env/native";

import settings from "../../app.settings.json";
import { openLink } from "@/lib/links";

/** A typed issue identifier ("kumo-54"), uppercased as the server keeps it; else null. */
export function asIdentifier(query: string) {
  const trimmed = query.trim();
  return /^[A-Za-z][A-Za-z0-9]*-\d+$/.test(trimmed) ? trimmed.toUpperCase() : null;
}

/** The web's workspace slug rule (packages/backend/convex/workspaces.ts). */
const slugPattern = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

const webUrl = env.EXPO_PUBLIC_WEB_URL ?? settings.webUrl;
/** The web app's host: the only https host whose links the app acts on. */
const webHost = new URL(webUrl).host.toLowerCase();

/** An issue's page on the web. */
export function issueWebUrl(slug: string, identifier: string) {
  return `${webUrl.replace(/\/+$/, "")}/${slug}/issue/${identifier}`;
}

/** A URL's host (userinfo and port included) and path, and whether it's https. A bare path has no host. */
function splitUrl(url: string) {
  // Always matches: every part is optional.
  const [, scheme = "", host = "", path = ""] = /^(?:([a-z][a-z0-9+.-]*):\/\/([^/?#]*))?([^?#]*)/i.exec(url.trim())!;
  return { https: scheme.toLowerCase() === "https", host: host.toLowerCase(), path };
}

/**
 * An issue's web link, `https://<the web app>/<workspace>/issue/<identifier>`, or the same path
 * under the app's own scheme (`<scheme>://<workspace>/issue/<identifier>`): its workspace slug and
 * identifier. The query, fragment, a trailing slash and the case are ignored. Null for anything
 * else, another site's https link included.
 */
export function parseIssueLink(url: string) {
  const { https, host, path } = splitUrl(url);
  if (https && host !== webHost) return null;
  // A web link's host is the site; a scheme link's "host" is the path's first part.
  const segments = (https ? path : `${host}/${path}`).split("/").filter(Boolean);
  if (segments.length !== 3 || segments[1].toLowerCase() !== "issue") return null;
  const slug = segments[0].toLowerCase();
  const identifier = asIdentifier(segments[2]);
  return slugPattern.test(slug) && identifier ? { slug, identifier } : null;
}

/**
 * expo-router's +native-intent hook. An issue link becomes the `open` route, which signs
 * in if needed, switches workspace and opens the issue. Any other link to the web app opens in the
 * in-app browser, and the app stays where it was. Another site's https link opens nothing: any
 * Android app can send one, and it mustn't show inside Kumo. Everything else (the dev client's
 * links, the app's own) passes through.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  const link = parseIssueLink(path);
  if (link) return `/open/${link.slug}/${link.identifier}`;
  const { https, host } = splitUrl(path);
  if (!https) return path;
  // The in-app browser, not Linking.openURL: that would hand an issue-like link straight back here.
  if (host === webHost) openLink(path);
  return initial ? "/" : null;
}
