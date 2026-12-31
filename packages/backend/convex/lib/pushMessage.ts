/**
 * The push message for one notification, minus
 * its `to`. Pure — `bun`-testable.
 */

import { htmlToDiscordMarkdown } from "./discordMarkdown";
import { ROLE_NAMES, type Role } from "./roles";

/** The Android channel each kind shows through; the app creates channels with these ids. */
export const CHANNELS = {
  assigned: "assignments",
  mentioned: "mentions",
  commented: "comments",
  subscribed: "status",
} as const;

export type PushInput = {
  notification: {
    _id: string;
    type: keyof typeof CHANNELS;
    data?: { roles?: unknown; commentId?: unknown; field?: unknown; handed?: unknown };
  };
  actorName: string;
  workspace: { _id: string; name: string; slug: string };
  issue: { _id: string; identifier: string; title: string; status: string };
  /** The issue's Team, for a Team move. */
  teamName?: string;
  /** The comment a "commented" or "mentioned" row names. */
  commentHtml?: string;
  /** The person's unread total (`getUnreadCounts().total`). */
  badge: number;
};

export function pushMessage({ notification, actorName, workspace, issue, teamName, commentHtml, badge }: PushInput) {
  const { type, data } = notification;
  const line = commentHtml === undefined ? "" : firstLine(commentHtml);
  const commentId = typeof data?.commentId === "string" ? data.commentId : undefined;
  return {
    // Expo rejects a push over 4096 bytes, and titles and names have no limit.
    title: title(notification, clip(actorName, 60), issue, teamName),
    subtitle: clip(workspace.name, 60),
    body: `${clip(issue.title, 150)}${line && `\n${line}`}`,
    badge,
    sound: "default",
    // Android delays "normal" pushes in Doze; these are all shown to the person.
    priority: "high",
    // Stacked by issue on iOS (Android has no equivalent that doesn't replace).
    threadId: issue._id,
    channelId: CHANNELS[type],
    data: {
      // The web path; the ids are the fallback when the slug was renamed.
      url: `/${workspace.slug}/issue/${issue.identifier}`,
      workspaceId: workspace._id,
      issueId: issue._id,
      notificationId: notification._id,
      // Where a comment push opens the issue.
      ...(commentId && { commentId }),
    },
  };
}

/** The event: "Omar commented on KUMO-61", "KUMO-63 moved to Testing". */
function title({ type, data }: PushInput["notification"], actor: string, issue: PushInput["issue"], teamName?: string) {
  const on = issue.identifier;
  switch (type) {
    case "assigned": {
      const roles = (Array.isArray(data?.roles) ? data.roles : []).map((role: Role) => ROLE_NAMES[role]).filter(Boolean);
      // Rows from before Roles were recorded name none.
      return roles.length === 0 ? `${actor} assigned you to ${on}` : `${actor} assigned you as ${andList(roles)} on ${on}`;
    }
    case "mentioned":
      return `${actor} mentioned you on ${on}`;
    case "commented":
      return `${actor} commented on ${on}`;
    case "subscribed":
      // The change made it theirs (activities.ts notifyUpdated).
      if (data?.handed) return `${actor} handed you ${on}`;
      // "Team" tells a Team move apart from a status with the same name.
      return data?.field === "team" && teamName ? `${on} moved to Team ${teamName}` : `${on} moved to ${issue.status}`;
  }
}

/** "QA", "Designer and QA", "Product Lead, Designer and QA". */
function andList(names: string[]) {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]!;
}

/** At most `max` characters (code points), ending in "…" when cut. */
function clip(text: string, max: number) {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : text;
}

/** The comment's first line of text, with Discord markdown's marks dropped, cut to 140 characters. */
export function firstLine(html: string) {
  const line =
    htmlToDiscordMarkdown(html)
      .split("\n")
      .map((text) => text.replace(/^(#+|>+|-|\d+\.)\s+/, "").replace(/\*\*|~~|`/g, "").trim())
      .find(Boolean) ?? "";
  return clip(line, 140);
}
