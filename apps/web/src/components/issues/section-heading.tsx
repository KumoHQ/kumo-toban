import { Plus } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Heads one part of an issue: its checklists, sub-issues, relations. */
export function SectionHeading({ title, count, children }: { title: ReactNode; count?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-1 flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h3 className="flex min-w-0 items-baseline gap-2 text-[13px] font-semibold">
        <span className="min-w-0 truncate">{title}</span>
        {count !== undefined && <span className="shrink-0 font-normal text-muted-foreground tabular-nums">{count}</span>}
      </h3>
      {children && <div className="flex items-center gap-0.5">{children}</div>}
    </div>
  );
}

/**
 * What a part of an issue is while it has nothing in it. `IssueSections` lines
 * these up in one row after the parts that do.
 */
export function AddButton({ children, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button variant="ghost" size="sm" className="order-last font-normal" {...props}>
      <Plus />
      {children}
    </Button>
  );
}

/** Each part takes a full line; the add buttons of empty parts share the last one. */
export function IssueSections({ children }: { children: ReactNode }) {
  return <div className="-mx-2.5 flex flex-wrap items-center gap-y-5 empty:hidden [&>section]:mx-2.5 [&>section]:w-[calc(100%-1.25rem)]">{children}</div>;
}
