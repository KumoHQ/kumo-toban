export type IssueLabel = { _id: string; name: string; color: string };

export function LabelChip({ label }: { label: Pick<IssueLabel, "name" | "color"> }) {
  return (
    <span className="inline-flex h-5 min-w-0 items-center gap-1.5 rounded-full border px-2 text-xs text-muted-foreground">
      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: label.color }} />
      <span className="truncate">{label.name}</span>
    </span>
  );
}
