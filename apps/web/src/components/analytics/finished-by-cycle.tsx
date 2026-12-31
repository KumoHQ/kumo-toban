import Link from "next/link";
import type { CSSProperties } from "react";
import type { Cycle } from "@/components/cycles/cycle-dialog";
import { cycleCounts, cycleDates } from "@/lib/cycles";
import { cn } from "@/lib/utils";

/** How many issues each of these cycles finished, a column each, against their average. */
export function FinishedByCycle({ cycles, hrefFor }: { cycles: Cycle[]; hrefFor: (cycle: Cycle) => string }) {
  const done = cycles.map((c) => cycleCounts(c).done);
  const most = Math.max(1, ...done);
  const average = done.reduce((a, b) => a + b, 0) / done.length;

  return (
    <div className="@container relative pt-5 pr-[74px]">
      {/* 160px of columns, over 40px of names. */}
      <ul className="flex text-xs">
        {cycles.map((cycle, i) => (
          <li key={cycle._id} className={cn("min-w-0 flex-1", i < cycles.length - 5 && "@max-lg:hidden", i < cycles.length - 3 && "@max-3xs:hidden")}>
            <Link
              href={hrefFor(cycle) as any}
              title={`${cycle.name}, ${cycleDates(cycle)}`}
              className="group flex flex-col items-center rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="flex h-40 w-full flex-col items-center justify-end border-b">
                <span className="relative z-10 mb-0.5 bg-background px-1 text-[13px] leading-[22px] font-semibold tabular-nums">
                  {done[i]}
                  <span className="sr-only"> finished in</span>
                </span>
                <span
                  aria-hidden
                  style={{ "--share": done[i]! / most } as CSSProperties}
                  className="h-[calc(var(--share)*(100%-24px))] w-[calc(100%-8px)] max-w-14 rounded-t-[3px] bg-(--success) group-hover:opacity-85"
                />
              </span>
              <span className="mt-2 line-clamp-2 h-8 text-center break-words text-muted-foreground group-hover:text-foreground">{cycle.name}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div
        aria-hidden
        style={{ "--share": average / most } as CSSProperties}
        className="pointer-events-none absolute inset-x-0 bottom-[calc(33px+var(--share)*135px)] flex items-center gap-2 text-xs text-muted-foreground"
      >
        <span className="flex-1 border-t-[1.5px] border-dashed border-muted-foreground" />
        <span className="w-16 shrink-0">Average</span>
      </div>
      <p className="sr-only">{Math.round(average * 10) / 10} on average.</p>
    </div>
  );
}
