import type { CSSProperties } from "react";
import { holdersOf, TO_DO } from "@/lib/cycles";
import { cn } from "@/lib/utils";
import { PersonAvatar } from "@/components/issues/crew-strip";
import type { IssueRowData } from "@/components/issues/issue-rows";

/** Who has these open issues now, a bar each, and what they have to do with them. */
export function Holders({ open }: { open: IssueRowData[] }) {
  const holders = holdersOf(open);
  const most = Math.max(...holders.map((h) => h.count));
  return (
    <ul className="@container text-[13px]">
      {holders.map(({ person, count, roles }) => (
        // One line where there is room; else the bar goes under the name.
        <li
          key={person?._id ?? "nobody"}
          className="grid min-h-8 grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 py-1.5 @xl:flex @xl:py-0"
        >
          <PersonAvatar person={person} />
          <span className="truncate @xl:w-32">{person ? (person.name ?? "Unknown") : "Nobody"}</span>
          <span
            aria-hidden
            style={{ "--count": count, "--share": count / most } as CSSProperties}
            className={cn(
              "h-3 rounded-r-[3px] bg-(--information) @max-xl:order-last @max-xl:col-span-2 @max-xl:col-start-2",
              // 46px an issue, until the most anyone has would not fit.
              "w-[min(calc(var(--count)*46px),calc(var(--share)*100%))] @xl:w-[min(calc(var(--count)*46px),calc(var(--share)*(100%-24rem)))]",
              !person && "bg-input",
            )}
          />
          <span className="tabular-nums">
            <span className="font-semibold">{count}</span>
            <span className="ml-2.5 text-muted-foreground @max-xs:hidden">
              {roles.length === 1 ? TO_DO[roles[0]![0]] : roles.map(([role, n]) => `${n} ${TO_DO[role]}`).join(", ")}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
