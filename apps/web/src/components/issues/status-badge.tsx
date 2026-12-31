import { cn } from "@/lib/utils";
import type { WorkflowState } from "@/components/issues/issue-ads";
import { StatusMark } from "@/components/issues/status-mark";

/** A state's mark with its name beside it. */
export function StatusBadge({ name, type, role, className }: WorkflowState & { className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <StatusMark type={type} role={role} className="size-3.5" />
      <span className="truncate">{name}</span>
    </span>
  );
}
