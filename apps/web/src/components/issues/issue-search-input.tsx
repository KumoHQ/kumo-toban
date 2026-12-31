"use client";

import * as React from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

export function IssueSearchInput({
  value,
  onChange,
  placeholder = "Search issues...",
  ariaLabel = "Search issues",
  autoFocus,
  className,
}: {
  /** Committed search string (from URL param or local state). */
  value: string;
  /** Called with the debounced query (drives filtering / URL). */
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const [text, setText] = React.useState(value);
  const debounced = useDebouncedValue(text, 150);

  // Sync inward when the committed value changes externally (e.g. cleared elsewhere).
  React.useEffect(() => {
    setText((prev) => (prev === value ? prev : value));
  }, [value]);

  // Emit outward only when the debounced text differs from the committed value
  // (prevents an echo loop when the parent writes `value` back from `onChange`).
  React.useEffect(() => {
    if (debounced !== value) onChange(debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <div className={cn("relative w-56", className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        className="h-8 pl-8 pr-8 text-sm"
        aria-label={ariaLabel}
        autoFocus={autoFocus}
      />
      {text && (
        <button
          type="button"
          onClick={() => setText("")}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}
