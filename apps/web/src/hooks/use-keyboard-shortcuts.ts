"use client";

import * as React from "react";
import { useCreateIssue } from "@/components/create-issue-context";
import { useKeyboardNavigation } from "@/components/keyboard-navigation-context";
import { updateQuery } from "@/lib/query-string";

export function isInputFocused(e: KeyboardEvent): boolean {
  const target = e.target as HTMLElement;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable ||
    Boolean(target.closest("[contenteditable]"))
  );
}

/** A dialog, menu or list over the page, which gets the keys before the page does. */
export function isOverlayOpen(): boolean {
  return [...document.querySelectorAll("[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[data-tippy-root]")].some((el) =>
    el.checkVisibility(),
  );
}

export function useKeyboardShortcuts({
  onToggleShortcutsDialog,
}: {
  onToggleShortcutsDialog: () => void;
}) {
  const { openCreateIssue } = useCreateIssue();
  const { order } = useKeyboardNavigation();

  const orderRef = React.useRef(order);
  orderRef.current = order;

  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isInputFocused(e)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      // "?" also closes the list of shortcuts it opened.
      if (key !== "?" && isOverlayOpen()) return;

      switch (key) {
        case "c": {
          e.preventDefault();
          openCreateIssue();
          break;
        }
        case "j":
        case "k": {
          e.preventDefault();
          const ids = orderRef.current.map((i) => i._id);
          if (ids.length === 0) break;

          const currentIssueId = new URLSearchParams(
            window.location.search
          ).get("issue");
          const currentIndex = currentIssueId
            ? ids.indexOf(currentIssueId)
            : -1;

          let nextIndex: number;
          if (key === "j") {
            nextIndex =
              currentIndex === -1 ? 0 : Math.min(currentIndex + 1, ids.length - 1);
          } else {
            nextIndex =
              currentIndex === -1 ? 0 : Math.max(currentIndex - 1, 0);
          }

          updateQuery({ issue: ids[nextIndex] ?? null });
          break;
        }
        case "x": {
          const currentIssueId = new URLSearchParams(
            window.location.search
          ).get("issue");
          if (currentIssueId) {
            e.preventDefault();
            updateQuery({ issue: null });
          }
          break;
        }
        case "e": {
          const currentIssueId = new URLSearchParams(
            window.location.search
          ).get("issue");
          if (currentIssueId) {
            e.preventDefault();
            document.dispatchEvent(new CustomEvent("issue-edit-title"));
          }
          break;
        }
        case "h": {
          // The button that hands on the open issue does it, if there is one. The
          // panel comes last, and the issue in it is the open one.
          e.preventDefault();
          const openId = new URLSearchParams(window.location.search).get("issue");
          const buttons = document.querySelectorAll<HTMLElement>(openId ? `[data-hand-on="${CSS.escape(openId)}"]` : "[data-hand-on]");
          [...buttons].at(-1)?.click();
          break;
        }
        case "?": {
          e.preventDefault();
          onToggleShortcutsDialog();
          break;
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [openCreateIssue, onToggleShortcutsDialog]);
}
