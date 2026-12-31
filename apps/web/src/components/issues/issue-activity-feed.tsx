"use client";

import * as React from "react";
import { useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  ArrowRight,
  Calendar,
  Flag,
  FolderKanban,
  Link2,
  type LucideIcon,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Target,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { type Change, feedOf } from "@/lib/activity";
import { timeAgo } from "@/lib/date-utils";
import { cn, getErrorMessage } from "@/lib/utils";
import { CommentBody } from "@/components/issues/comment-body";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { StatusMark } from "@/components/issues/status-mark";

type CommentItem = {
  _id: string;
  _creationTime: number;
  body: string;
  author?: {
    _id: string;
    name?: string;
    avatarUrl?: string;
  } | null;
};

const NO_CHANGES: Change[] = [];

/** When it happened, with the exact time on hover. */
function Time({ at }: { at: number }) {
  const date = new Date(at);
  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })} className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">
      {timeAgo(at)}
    </time>
  );
}

const FIELD_ICONS: Record<string, LucideIcon> = {
  "product lead": UserRound,
  designer: UserRound,
  developer: UserRound,
  QA: UserRound,
  assignee: UserRound,
  priority: Flag,
  dueDate: Calendar,
  startDate: Calendar,
  projectId: FolderKanban,
  milestoneId: Target,
};
const KIND_ICONS: Partial<Record<Change["kind"], LucideIcon>> = { handoff: ArrowRight, moved: ArrowRight, status: ArrowRight, created: Plus, link: Link2 };

function ChangeLine({ change }: { change: Change }) {
  const Icon = KIND_ICONS[change.kind] ?? FIELD_ICONS[change.field ?? ""] ?? Pencil;
  return (
    <li className="flex gap-3 py-1 text-[13px] leading-[18px] text-muted-foreground">
      <span aria-hidden className="flex h-[18px] w-6 shrink-0 items-center justify-center">
        {change.state ? <StatusMark type={change.state.type} role={change.state.role} className="size-3.5" /> : <Icon className="size-3.5" />}
      </span>
      <span className="min-w-0 break-words">
        <span className="mr-1.5">
          {change.actor} {change.text}
        </span>{" "}
        <Time at={change.at} />
      </span>
    </li>
  );
}

/** More than this in a row, and the first ones wait behind a button. */
const MAX_CHANGES = 6;
const LAST_CHANGES = 3;

function Changes({ changes }: { changes: Change[] }) {
  const [isOpen, setIsOpen] = React.useState(false);
  const hidden = isOpen || changes.length <= MAX_CHANGES ? 0 : changes.length - LAST_CHANGES;
  return (
    <>
      {hidden > 0 && (
        <li className="py-0.5 pl-7">
          <Button variant="ghost" size="xs" className="font-normal text-muted-foreground" onClick={() => setIsOpen(true)}>
            Show {hidden} earlier changes
          </Button>
        </li>
      )}
      {changes.slice(hidden).map((change) => (
        <ChangeLine key={change.id} change={change} />
      ))}
    </>
  );
}

function CommentEditEditor({
  body,
  onSave,
  onCancel,
}: {
  body: string;
  onSave: (html: string) => void;
  onCancel: () => void;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: false }),
      Placeholder.configure({ placeholder: "Edit comment..." }),
    ],
    content: body,
    autofocus: "end",
    editorProps: {
      attributes: {
        class:
          "prose prose-sm dark:prose-invert max-w-none focus:outline-none min-h-[60px] px-3 py-2",
      },
      handleKeyDown: (_view, event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          const html = editor?.getHTML() ?? "";
          if (html && html !== "<p></p>") onSave(html);
          return true;
        }
        if (event.key === "Escape") {
          onCancel();
          return true;
        }
        return false;
      },
    },
  });

  return (
    <div className="mt-1 flex flex-col gap-2">
      <div className="rounded-md border">
        <EditorContent editor={editor} />
      </div>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          onClick={() => {
            const html = editor?.getHTML() ?? "";
            if (html && html !== "<p></p>") onSave(html);
          }}
        >
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <span className="text-xs text-muted-foreground ml-auto">
          Cmd+Enter to save, Esc to cancel
        </span>
      </div>
    </div>
  );
}

function CommentEntry({
  item,
  currentUserId,
  isNew,
  isFocused,
}: {
  item: CommentItem;
  currentUserId?: string;
  isNew?: boolean;
  isFocused?: boolean;
}) {
  const ref = React.useRef<HTMLLIElement>(null);
  React.useEffect(() => {
    if (isFocused) ref.current?.scrollIntoView({ block: "nearest" });
  }, [isFocused]);
  const [isEditing, setIsEditing] = React.useState(false);

  const updateComment = useMutation(api.comments.update);
  const deleteComment = useMutation(api.comments.remove);

  const isOwner = currentUserId && item.author?._id === currentUserId;

  async function handleDelete() {
    try {
      await deleteComment({ commentId: item._id as Id<"comments"> });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete comment"));
    }
  }

  return (
    <li ref={ref} className={cn("group flex items-start gap-3 py-2.5", (isNew || isFocused) && "-mx-3 rounded-lg bg-muted px-3")}>
      <PersonAvatar person={item.author ?? null} solid className="mt-0.5 size-6 text-[10px]" />
      <div className="flex-1 min-w-0">
        <div className="flex min-h-6 items-center gap-2">
          <span className="text-sm font-medium">
            {item.author?.name ?? "Someone"}
          </span>
          <Time at={item._creationTime} />
          {isNew && <span className="text-xs font-medium text-(--link)">New</span>}
          {isOwner && !isEditing && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="ml-auto opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100 [@media(hover:none)]:opacity-100"
                render={
                  <Button variant="ghost" size="icon" className="size-6" aria-label="Comment actions" />
                }
              >
                <MoreHorizontal className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="bottom">
                <DropdownMenuItem
                  onClick={() => setIsEditing(true)}
                >
                  <Pencil className="size-3.5" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={handleDelete}>
                  <Trash2 className="size-3.5" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {isEditing ? (
          <CommentEditEditor
            body={item.body}
            onSave={async (html) => {
              try {
                await updateComment({
                  commentId: item._id as Id<"comments">,
                  body: html,
                });
                setIsEditing(false);
              } catch (error) {
                toast.error(getErrorMessage(error, "Failed to update comment"));
              }
            }}
            onCancel={() => setIsEditing(false)}
          />
        ) : (
          <CommentBody html={item.body} />
        )}
      </div>
    </li>
  );
}

/** What people said about an issue and, when `changes` are given, what they did to it, in the order it happened. */
export function IssueActivityFeed({
  comments,
  changes = NO_CHANGES,
  isLoading,
  currentUserId,
  empty = "No comments yet.",
  newIds = [],
  focusId,
}: {
  comments?: CommentItem[];
  /** Oldest first. */
  changes?: Change[];
  isLoading?: boolean;
  currentUserId?: string;
  empty?: string;
  /** Comments to mark as new, and the one to bring into view. */
  newIds?: string[];
  focusId?: string;
}) {
  if (isLoading) {
    return <p className="py-4 text-xs text-muted-foreground">Loading...</p>;
  }

  const feed = feedOf(comments ?? [], changes);
  if (feed.length === 0) {
    return (
      <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <MessageSquare className="size-4" />
        {empty}
      </div>
    );
  }

  return (
    <ol className="flex flex-col">
      {feed.map((entry) =>
        entry.comment ? (
          <CommentEntry
            key={entry.comment._id}
            item={entry.comment}
            currentUserId={currentUserId}
            isNew={newIds.includes(entry.comment._id)}
            isFocused={entry.comment._id === focusId}
          />
        ) : (
          <Changes key={entry.changes[0]!.id} changes={entry.changes} />
        ),
      )}
    </ol>
  );
}
