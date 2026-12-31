"use client";

import { BookOpen, Bug, CheckSquare, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

export type IssueType = "story" | "bug" | "enhancement" | "task";

export const issueTypeConfig: Record<
  IssueType,
  { label: string; icon: typeof BookOpen; color: string }
> = {
  story: { label: "Story", icon: BookOpen, color: "text-[var(--information)]" },
  bug: { label: "Bug", icon: Bug, color: "text-[var(--destructive)]" },
  enhancement: { label: "Enhancement", icon: Sparkles, color: "text-[var(--discovery)]" },
  task: { label: "Task", icon: CheckSquare, color: "text-[var(--success)]" },
};

export function IssueTypeIcon({
  type,
  className,
}: {
  type: IssueType;
  className?: string;
}) {
  const config = issueTypeConfig[type] ?? issueTypeConfig.story;
  const Icon = config.icon;
  return <Icon className={cn("size-4", config.color, className)} />;
}
