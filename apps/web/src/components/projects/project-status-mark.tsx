import { CircleX } from "lucide-react";
import { StatusMark } from "@/components/issues/status-mark";
import { cn } from "@/lib/utils";
import type { ProjectStatus } from "@/lib/projects";

/** The same marks issues use, so half a circle means in progress everywhere. Write the status beside it. */
export function ProjectStatusMark({ status, className }: { status: ProjectStatus; className?: string }) {
  switch (status) {
    case "in_progress":
      return <StatusMark type="started" className={className} />;
    case "completed":
      return <StatusMark type="completed" className={className} />;
    case "planned":
      return <StatusMark className={className} />;
    case "paused":
      return <StatusMark type="cancelled" className={cn("text-muted-foreground", className)} />;
    case "cancelled":
      return <CircleX aria-hidden className={cn("size-4 shrink-0 text-foreground-subtlest", className)} />;
  }
}
