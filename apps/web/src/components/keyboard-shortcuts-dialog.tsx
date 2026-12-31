"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const shortcuts = [
  { key: "C", description: "Create new issue" },
  { key: "J", description: "Select next issue" },
  { key: "K", description: "Select previous issue" },
  { key: "X or Esc", description: "Close issue panel" },
  { key: "E", description: "Edit issue title" },
  { key: "H", description: "Hand the issue to the next person" },
  { key: "?", description: "Show keyboard shortcuts" },
  { key: "\u2318 K", description: "Open command palette" },
  { key: "\u2318 B", description: "Toggle sidebar" },
];

export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        <div className="space-y-1">
          {shortcuts.map((s) => (
            <div
              key={s.key}
              className="flex items-center justify-between py-1.5 text-sm"
            >
              <span className="text-muted-foreground">{s.description}</span>
              <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-[4px] bg-accent px-1.5 text-xs font-medium text-muted-foreground">
                {s.key}
              </kbd>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
