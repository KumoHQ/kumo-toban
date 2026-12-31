/**
 * Inline comment media and mention spans — the same Tiptap HTML the web editor
 * produces — and the rules for fetching media by URL. Shared by the MCP tools
 * and upload links.
 * Pure (no Convex imports) — `bun`-testable.
 */

import { FILE_CHIP_CLASS, VIDEO_BLOCK_CLASS, VIDEO_DOWNLOAD_CLASS, VIDEO_PLAYER_CLASS } from "./richTextClasses";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * A mention of a user, as the web editor's Mention node renders it. One
 * formatter for MCP, upload links and the phone. `data-type` must come directly
 * before `data-id`: that's what `extractMentionedUserIds` (lib/mentions.ts)
 * matches, so any other order silently drops the mention's notification.
 */
export function mentionSpanHtml(userId: string, name: string): string {
  const label = escapeHtml(name);
  return `<span data-type="mention" data-id="${escapeHtml(userId)}" data-label="${label}">@${label}</span>`;
}

/**
 * Inline-media HTML matching the web app's Tiptap vocabulary, so media posted
 * over MCP or an upload link renders identically to editor uploads: images as
 * plain <img>, videos as the video-attachment player block, everything else as
 * a file-attachment chip.
 */
export function mediaBlockHtml(
  url: string,
  name: string,
  mimeType: string,
  size: number,
): string {
  const eName = escapeHtml(name);
  const eUrl = escapeHtml(url);
  // From MCP callers and upload Content-Type headers, so escaped like the rest.
  const eMime = escapeHtml(mimeType);
  if (mimeType.startsWith("image/")) {
    return `<img src="${eUrl}" alt="${eName}">`;
  }
  if (mimeType.startsWith("video/")) {
    return (
      `<div src="${eUrl}" data-file-name="${eName}" data-file-size="${size}" ` +
      `data-mime-type="${eMime}" data-type="video-attachment" class="${VIDEO_BLOCK_CLASS}">` +
      `<video src="${eUrl}" controls="true" preload="metadata" playsinline="true" ` +
      `class="${VIDEO_PLAYER_CLASS}"></video>` +
      `<a href="${eUrl}" target="_blank" rel="noopener noreferrer" download="${eName}" ` +
      `class="${VIDEO_DOWNLOAD_CLASS}" data-mime-type="${eMime}">` +
      `${eName} (${formatFileSize(size)}) — download</a></div>`
    );
  }
  return (
    `<a data-type="file-attachment" href="${eUrl}" src="${eUrl}" data-file-name="${eName}" ` +
    `data-file-size="${size}" data-mime-type="${eMime}" target="_blank" ` +
    `rel="noopener noreferrer" title="${eName}" class="${FILE_CHIP_CLASS}">` +
    `${eName} (${formatFileSize(size)})</a>`
  );
}

/** Google Drive / Dropbox share pages → the file itself. Other URLs unchanged. */
export function directDownloadUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  if (url.hostname === "drive.google.com") {
    const id = url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] ?? url.searchParams.get("id");
    if (id) return `https://drive.google.com/uc?export=download&id=${id}`;
  }
  if (/(^|\.)dropbox\.com$/.test(url.hostname) && url.searchParams.get("dl") === "0") {
    url.searchParams.set("dl", "1");
    return url.toString();
  }
  return raw;
}

/**
 * Why a URL may not be fetched, or null. Public http(s) only: no other
 * schemes, no private addresses as written. `fetchPublic` also checks where the
 * name points.
 */
export function urlFetchProblem(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "not a valid URL";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "only http(s) URLs can be fetched";
  return isPrivateHost(url.hostname) ? "private or local addresses can't be fetched" : null;
}

/** Whether a host name or an IP address is anything but a public one. */
function isPrivateHost(name: string): boolean {
  const host = name.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  // Public IPv6 starts with 2 or 3. 2002: holds an IPv4 address, which can be a private one.
  if (host.includes(":")) return !/^[23]/.test(host) || host.startsWith("2002:");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b, c] = host.split(".").map(Number) as [number, number, number];
    return (
      [0, 10, 127].includes(a) ||
      a >= 224 || // multicast and reserved
      (a === 100 && b >= 64 && b < 128) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) ||
      (a === 192 && (b === 168 || (b === 0 && c === 0))) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  // A name without a dot is localhost, or another service in Docker.
  return !host.includes(".") || /\.(localhost|local|internal)$/.test(host);
}

/**
 * Fetches a public link. Each address on the way is checked: a public name can
 * point into the server's own network, and a public page can redirect there.
 * shortcut: fetch looks the name up again, so a name server that changes its
 * answer in between gets through; connect to the checked address if that matters.
 */
export async function fetchPublic(link: string, addressesOf: (host: string) => Promise<string[]>, signal?: AbortSignal): Promise<Response> {
  let url = link;
  for (let hop = 0; hop < 6; hop++) {
    const problem = urlFetchProblem(url);
    if (problem) throw new Error(problem);
    const addresses = await addressesOf(new URL(url).hostname.replace(/^\[|\]$/g, ""));
    if (addresses.length === 0 || addresses.some(isPrivateHost)) throw new Error("private or local addresses can't be fetched");
    const res = await fetch(url, { signal, redirect: "manual" });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) return res;
    url = new URL(next, url).toString();
  }
  throw new Error("too many redirects");
}

/**
 * The Slack file id in a Slack file link, or null: a permalink
 * (`<team>.slack.com/files/U…/F…/name`) or a file URL
 * (`files.slack.com/files-pri/T…-F…/…`). Slack files need a token, so the
 * caller fetches them through Slack's API rather than as public links.
 */
export function slackFileId(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host === "files.slack.com") return url.pathname.match(/^\/files-(?:pri|tmb)\/T[A-Z0-9]+-(F[A-Z0-9]+)/)?.[1] ?? null;
  if (host.endsWith(".slack.com")) return url.pathname.match(/^\/files\/[^/]+\/(F[A-Z0-9]+)/)?.[1] ?? null;
  return null;
}

/**
 * The channel and message timestamp in a Slack message link
 * (`<team>.slack.com/archives/C…/p1792161484522449`, a thread reply's too),
 * or null. Clients that read Slack often have only this, not the file's link.
 */
export function slackMessageRef(raw: string): { channel: string; ts: string } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!url.hostname.toLowerCase().endsWith(".slack.com")) return null;
  const m = url.pathname.match(/^\/archives\/([CGD][A-Z0-9]+)\/p(\d{10})(\d{6})$/);
  return m ? { channel: m[1]!, ts: `${m[2]}.${m[3]}` } : null;
}

export function fileNameFromUrl(raw: string): string {
  try {
    const last = new URL(raw).pathname.split("/").filter(Boolean).pop();
    return last ? decodeURIComponent(last) : "file";
  } catch {
    return "file";
  }
}

/** "image/png; charset=binary" → "image/png". */
export function mimeFromContentType(header: string | null): string | null {
  const type = header?.split(";")[0]?.trim().toLowerCase();
  return type || null;
}
