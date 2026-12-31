"use client";

import type { api } from "@kumo-toban/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import * as React from "react";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { shortTime } from "@/lib/date-utils";
import { notificationText } from "@/lib/notification-text";
import { cn } from "@/lib/utils";

export type Notification = FunctionReturnType<typeof api.notifications.list>[number];

/** Who did what, to which issue and, for a comment, its first line. Loud until it is read. */
export function NotificationRow({
  notification,
  now,
  isSelected,
  onClick,
}: {
  notification: Notification;
  now: number;
  isSelected: boolean;
  onClick: () => void;
}) {
  const { actor, issueIdentifier, issueTitle, snippet, read, _creationTime } = notification;
  const ref = React.useRef<HTMLButtonElement>(null);

  // J and K move the selection, so bring its row along.
  React.useEffect(() => {
    if (isSelected) ref.current?.scrollIntoView({ block: "nearest" });
  }, [isSelected]);

  return (
    <button
      ref={ref}
      type="button"
      aria-current={isSelected || undefined}
      onClick={onClick}
      className={cn(
        "flex w-full scroll-mt-8 cursor-pointer gap-3 border-b px-4 py-2.5 text-left text-[13px] leading-5 text-muted-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
        !read && "text-foreground",
        isSelected && "bg-selected text-foreground hover:bg-selected-hovered",
      )}
    >
      <PersonAvatar
        person={actor && { ...actor, name: actor.name ?? actor.email }}
        solid={!read}
        className="mt-0.5 size-6 text-[10px]"
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className={cn("min-w-0 flex-1 truncate", !read && "font-semibold")}>
            {actor?.name ?? "Someone"} {notificationText(notification)}
          </span>
          <time
            dateTime={new Date(_creationTime).toISOString()}
            title={new Date(_creationTime).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
            className="shrink-0 text-xs text-muted-foreground"
          >
            {shortTime(_creationTime, now)}
          </time>
          {!read && <span role="img" aria-label="Unread" className="size-2 shrink-0 rounded-full bg-(--information)" />}
        </span>
        <span className="block truncate">
          {issueIdentifier ? (
            <>
              <span className="mr-1.5 tabular-nums">{issueIdentifier}</span>
              {issueTitle}
            </>
          ) : (
            "An issue that was deleted, or that you can no longer see"
          )}
        </span>
        {snippet && <span className="block truncate text-muted-foreground">{snippet}</span>}
      </span>
    </button>
  );
}
