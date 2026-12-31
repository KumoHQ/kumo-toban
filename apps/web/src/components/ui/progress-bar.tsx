import { cn } from "@/lib/utils";

/** Done in green, in progress in sky, the rest in line. Always write the numbers beside it: screen readers skip the bar. */
export function ProgressBar({ done, started = 0, total, className }: { done: number; started?: number; total: number; className?: string }) {
  const parts = [
    { count: done, colour: "bg-(--success)" },
    { count: started, colour: "bg-(--information)" },
    { count: total - done - started, colour: "bg-border" },
  ].filter((p) => p.count > 0);
  return (
    <span aria-hidden className={cn("flex h-1.5 shrink-0 gap-0.5 overflow-hidden rounded-full", total === 0 && "bg-border", className)}>
      {parts.map(({ count, colour }) => (
        <span key={colour} className={colour} style={{ flex: `${count} 0 0` }} />
      ))}
    </span>
  );
}
