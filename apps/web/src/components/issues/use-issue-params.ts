"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { updateQuery } from "@/lib/query-string";
import type { IssueTab } from "@/components/issues/issue-ads";
import { parseBoardOrder, parseIssueFilters } from "@/components/issues/issue-filter-utils";
import type { SortBy } from "@/components/issues/issue-filters";
import type { GroupBy } from "@/components/issues/issue-list";

/** The issue pages keep their filters, view options and open issue in the URL. The defaults are the page's own. */
export function useIssueParams(defaultGroupBy: GroupBy = "status", defaultSortBy: SortBy = "priority") {
  const searchParams = useSearchParams();
  const show = searchParams.get("show");
  return {
    searchParams,
    updateParams: updateQuery,
    filters: React.useMemo(() => parseIssueFilters(searchParams), [searchParams]),
    /** On a team's pages. A status filter says itself which states to show, so it takes the tab's place. */
    tab: (searchParams.has("status") || show === "all" ? "all" : show === "backlog" ? show : "active") as IssueTab,
    setTab: (tab: IssueTab) => updateQuery({ show: tab === "active" ? null : tab, status: null }),
    search: searchParams.get("q") ?? "",
    groupBy: (searchParams.get("groupBy") as GroupBy) || defaultGroupBy,
    sortBy: (searchParams.get("sortBy") as SortBy) || defaultSortBy,
    orderBy: parseBoardOrder(searchParams.get("order")),
    showArchived: searchParams.get("archived") === "true",
    selectedIssueId: searchParams.get("issue"),
    openIssue: (issueId: string) => updateQuery({ issue: issueId }),
  };
}
