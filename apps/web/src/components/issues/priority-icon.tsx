import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Priority = "urgent" | "high" | "medium" | "low" | "none";

const staff = <path d="M4.5 13.5L13.5 4.5L10.3 1.3" />;

/** A slanted staff that gains strokes; Urgent is a flag, and the only coloured one (apps/web/DESIGN.md). */
const priorityConfig: Record<Priority, { label: string; className: string; shape: ReactNode }> = {
  urgent: {
    label: "Urgent",
    className: "text-destructive",
    shape: <><path d="M13.5 4.5L6.8 2L8.8 9.2L13.5 4.5Z" fill="currentColor" /><path d="M13.5 4.5L3.5 14.5" /></>,
  },
  high: { label: "High", className: "text-foreground", shape: <>{staff}<path d="M10.7 7.3L7.5 4.1M7.9 10.1L4.7 6.9" /></> },
  medium: { label: "Medium", className: "text-muted-foreground", shape: <>{staff}<path d="M10.7 7.3L7.5 4.1" /></> },
  low: { label: "Low", className: "text-muted-foreground", shape: staff },
  none: { label: "No priority", className: "text-foreground-subtlest", shape: <path d="M4.5 8H11.5" /> },
};

export function PriorityIcon({ priority, className }: { priority: Priority; className?: string }) {
  const config = priorityConfig[priority] ?? priorityConfig.none;
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label={config.label}
      className={cn("size-4 shrink-0", config.className, className)}
    >
      <title>{config.label}</title>
      {config.shape}
    </svg>
  );
}

export { priorityConfig };
export type { Priority };
