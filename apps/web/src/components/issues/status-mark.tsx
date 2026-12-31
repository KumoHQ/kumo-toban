import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { statusMarkKind, type StatusMarkKind, type WorkflowState } from "@/components/issues/issue-ads";

const ring = <circle cx="8" cy="8" r="5.7" fill="none" stroke="currentColor" strokeWidth="1.6" />;

const MARKS: Record<StatusMarkKind, { className: string; shape: ReactNode }> = {
  backlog: {
    className: "text-foreground-subtlest",
    shape: <circle cx="8" cy="8" r="5.7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="1.8 1.78" />,
  },
  todo: { className: "text-muted-foreground", shape: ring },
  design: { className: "text-(--discovery)", shape: <>{ring}<path d="M8 4A4 4 0 0 1 12 8H8Z" fill="currentColor" /></> },
  progress: { className: "text-(--information)", shape: <>{ring}<path d="M8 4A4 4 0 0 1 8 12Z" fill="currentColor" /></> },
  qa: { className: "text-(--warning)", shape: <>{ring}<path d="M8 4A4 4 0 1 1 4 8H8Z" fill="currentColor" /></> },
  done: {
    className: "text-(--success)",
    shape: (
      <>
        <circle cx="8" cy="8" r="6.5" fill="currentColor" />
        <path d="M5.2 8.2L7.2 10.2L10.9 6.2" fill="none" stroke="var(--success-foreground)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  canceled: {
    className: "text-foreground-subtlest",
    shape: <>{ring}<rect x="5" y="7.2" width="6" height="1.6" rx="0.8" fill="currentColor" /></>,
  },
};

/** A circle that fills as work moves. Pass `label` where the state's name is not written beside it. */
export function StatusMark({
  type,
  role,
  label,
  className,
}: Pick<WorkflowState, "type" | "role"> & { label?: string; className?: string }) {
  const mark = MARKS[statusMarkKind({ type, role })];
  return (
    <svg
      viewBox="0 0 16 16"
      className={cn("size-4 shrink-0", mark.className, className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {label && <title>{label}</title>}
      {mark.shape}
    </svg>
  );
}
