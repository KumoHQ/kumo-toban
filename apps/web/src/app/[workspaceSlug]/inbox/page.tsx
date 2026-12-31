"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { Check, Inbox, ListFilter } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { NotificationPreview } from "@/components/notifications/notification-preview";
import { type Notification, NotificationRow } from "@/components/notifications/notification-row";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { isInputFocused, isOverlayOpen } from "@/hooks/use-keyboard-shortcuts";
import { useNow } from "@/hooks/use-now";
import { cn, getErrorMessage } from "@/lib/utils";

/** What happened on the reader's issues, and beside it the issue itself (`?item=<notification id>`). */
export default function InboxPage() {
  const { workspaceId } = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const chosenId = useSearchParams().get("item");
  const now = useNow();
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  // Read during this visit. They stay under New, so nothing moves away from under the reader.
  const [justRead, setJustRead] = React.useState<Notification[]>([]);

  const notifications = useQuery(api.notifications.list, { workspaceId });
  // The list stops at some point, and what is unread past it counts too.
  const unread = useQuery(api.notifications.getUnreadCount, { workspaceId });
  const markIssueRead = useMutation(api.notifications.markReadForIssue);
  const markOneRead = useMutation(api.notifications.markAsRead);
  const markAllRead = useMutation(api.notifications.markAllAsRead);

  const isNew = (n: Notification) => !n.read || justRead.some((r) => r._id === n._id);
  // The list drops older read ones about an issue out of reach, also while they are open here.
  const dropped = justRead.filter((r) => !r.issueIdentifier && !notifications?.some((n) => n._id === r._id));
  const fresh = [...(notifications ?? []).filter(isNew), ...dropped].sort((a, b) => b._creationTime - a._creationTime);
  const earlier = unreadOnly ? [] : (notifications ?? []).filter((n) => !isNew(n));
  const shown = [...fresh, ...earlier];

  const chosen = shown.find((n) => n._id === chosenId);
  // Beside the list there is room to show the first one before anything is chosen.
  const selected = chosen ?? shown[0];

  async function run(action: Promise<unknown>) {
    try {
      await action;
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't mark as read"));
      return false;
    }
  }

  async function markRead(n: Notification) {
    if (n.read) return;
    // The preview shows the whole issue, so everything about it has been seen.
    const seen = fresh.filter((f) => !f.read && (f === n || (n.issueId && f.issueId === n.issueId)));
    setJustRead((rows) => [...rows, ...seen.map((f) => ({ ...f, read: true }))]);
    if (!(await run(n.issueId ? markIssueRead({ issueId: n.issueId }) : markOneRead({ notificationId: n._id })))) {
      setJustRead((rows) => rows.filter((r) => !seen.some((f) => f._id === r._id)));
    }
  }

  function choose(n: Notification) {
    const href = `${pathname}?item=${n._id}` as any;
    // The first one can be left with the browser's Back, which on a phone is the way to the list.
    if (chosen) router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
    void markRead(n);
  }

  // J and K, as in the issue lists.
  const step = React.useRef<(by: 1 | -1) => void>(() => {});
  step.current = (by) => {
    // Where the list has the screen to itself, none of them is open yet.
    const open = chosen ?? (window.matchMedia("(min-width: 64rem)").matches ? selected : undefined);
    const next = shown[open ? shown.indexOf(open) + by : 0];
    if (!next) return;
    if (open) void markRead(open); // it was on screen
    choose(next);
  };
  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isInputFocused(e) || isOverlayOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "j") step.current(1);
      if (key === "k") step.current(-1);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const row = (n: Notification) => (
    // On a phone nothing is chosen until it is tapped, so the first one is not marked there.
    <li key={n._id} className={cn(!chosen && "max-lg:[&>button]:bg-transparent")}>
      <NotificationRow notification={n} now={now} isSelected={n === selected} onClick={() => choose(n)} />
    </li>
  );

  return (
    <div className="flex h-svh min-h-0">
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col lg:flex-none lg:border-r",
          selected || !notifications ? "lg:w-[clamp(20rem,33vw,26.25rem)]" : "lg:flex-1 lg:border-r-0",
          chosen && "max-lg:hidden",
        )}
      >
        <PageHeader
          title="Inbox"
          actions={
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-pressed={unreadOnly}
                aria-label="Unread only"
                title={unreadOnly ? "Show all" : "Show unread only"}
                className={cn(unreadOnly && "bg-accent text-foreground")}
                onClick={() => setUnreadOnly(!unreadOnly)}
              >
                <ListFilter />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={!unread?.count}
                onClick={() => {
                  setJustRead([]);
                  void run(markAllRead({ workspaceId }));
                }}
              >
                <Check />
                <span className="@max-xs/header:sr-only">Mark all read</span>
              </Button>
            </>
          }
        />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!notifications && <ListSkeleton />}
          {notifications && shown.length === 0 && (
            <EmptyState
              icon={Inbox}
              title="You're all caught up"
              description={
                unreadOnly
                  ? "Nothing unread."
                  : "Comments, mentions and handovers on your issues show up here."
              }
              className="h-full"
            />
          )}
          {fresh.length > 0 && <Group label="New">{fresh.map(row)}</Group>}
          {earlier.length > 0 && <Group label="Earlier">{earlier.map(row)}</Group>}
        </div>
      </div>

      {selected && (
        <section aria-label="Issue" className={cn("flex min-w-0 flex-1 flex-col", !chosen && "max-lg:hidden")}>
          <NotificationPreview
            notification={selected}
            newComments={fresh.flatMap((n) => (n.issueId === selected.issueId ? (n.data?.commentId ?? []) : []))}
            onMarkRead={() => void markRead(selected)}
            onBack={() => router.replace(pathname as any, { scroll: false })}
          />
        </section>
      )}
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label}>
      <h2 className="sticky top-0 z-10 flex h-[30px] items-center border-b bg-muted px-4 text-xs font-medium text-muted-foreground">
        {label}
      </h2>
      <ul>{children}</ul>
    </section>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your notifications">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex gap-3 border-b px-4 py-3">
          <Skeleton className="size-6 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
