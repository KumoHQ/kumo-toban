"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The 34px bar over a group of rows. It folds them away. */
export function GroupHeading({
  icon,
  label,
  count,
  isOpen,
  onToggle,
  className,
}: {
  icon?: ReactNode;
  label: string;
  count: number | string;
  isOpen: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <div className={cn("flex h-[34px] items-center border-b bg-muted text-[13px]", className)}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="sticky left-0 flex h-full cursor-pointer items-center gap-2.5 px-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        <ChevronDown className={cn("size-4 text-muted-foreground", !isOpen && "-rotate-90")} />
        {icon}
        <span className="font-semibold">{label}</span>
        <span className="text-muted-foreground tabular-nums">{count}</span>
      </button>
    </div>
  );
}
