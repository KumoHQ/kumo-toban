"use client";

import { LayoutList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import type { IssueTab } from "@/components/issues/issue-ads";

const TABS: { value: IssueTab; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "backlog", label: "Backlog" },
  { value: "all", label: "All" },
];

export function IssueTabSwitch({ value, onChange }: { value: IssueTab; onChange: (tab: IssueTab) => void }) {
  return <Segmented label="Issues to show" value={value} options={TABS} onChange={onChange} />;
}

/** For a tab with nothing on it, when the other tabs do have `count` issues. */
export function EmptyTab({ tab, count, onShowAll }: { tab: IssueTab; count: number; onShowAll: () => void }) {
  return (
    <div className="flex flex-1 items-center justify-center py-16">
      <EmptyState
        icon={LayoutList}
        title={tab === "backlog" ? "Nothing in the backlog" : "Nothing active"}
        description={count === 1 ? "There is 1 issue under All." : `There are ${count} issues under All.`}
        action={
          <Button size="sm" variant="outline" onClick={onShowAll}>
            Show all issues
          </Button>
        }
      />
    </div>
  );
}
