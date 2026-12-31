"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MentionUser {
  id: string;
  name: string;
  avatarUrl?: string;
}

interface MentionListProps {
  items: MentionUser[];
  command: (item: { id: string; label: string }) => void;
}

export interface MentionListHandle {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const MentionList = React.forwardRef<MentionListHandle, MentionListProps>(
  function MentionList({ items, command }, ref) {
    const [selectedIndex, setSelectedIndex] = React.useState(0);

    // Reset selection when items change
    React.useEffect(() => {
      setSelectedIndex(0);
    }, [items]);

    function selectItem(index: number) {
      const item = items[index];
      if (item) {
        command({ id: item.id, label: item.name });
      }
    }

    React.useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }: { event: KeyboardEvent }) => {
        if (event.key === "ArrowUp") {
          setSelectedIndex((prev) =>
            prev <= 0 ? items.length - 1 : prev - 1
          );
          return true;
        }

        if (event.key === "ArrowDown") {
          setSelectedIndex((prev) =>
            prev >= items.length - 1 ? 0 : prev + 1
          );
          return true;
        }

        if (event.key === "Enter") {
          selectItem(selectedIndex);
          return true;
        }

        return false;
      },
    }));

    if (items.length === 0) {
      return (
        <div className="rounded-xl border border-border bg-popover p-2 text-sm text-muted-foreground shadow-overflow">
          No results
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-border bg-popover p-1 shadow-overflow">
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-left transition-colors",
              index === selectedIndex
                ? "bg-accent text-foreground"
                : "text-popover-foreground hover:bg-accent"
            )}
            onClick={() => selectItem(index)}
          >
            <Avatar size="sm">
              {item.avatarUrl && <AvatarImage src={item.avatarUrl} alt={item.name} />}
              <AvatarFallback>
                {item.name
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .toUpperCase()
                  .slice(0, 2)}
              </AvatarFallback>
            </Avatar>
            <span className="truncate">{item.name}</span>
          </button>
        ))}
      </div>
    );
  }
);
