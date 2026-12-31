"use client";

import { Columns3, List } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { useStoredValue } from "@/hooks/use-stored-value";

export type IssueView = "list" | "board";

/** The view someone last chose for a team: the sidebar opens teams in it. */
export const TEAM_VIEW_KEY = "kumo:team-view";

export const ISSUE_VIEWS = [
  { value: "list", label: "List", icon: List },
  { value: "board", label: "Board", icon: Columns3 },
] as const;

/** Pass `hrefFor` on a team's pages, where the two views are two pages, `onChange` where one page shows both. */
export function ListBoardSwitch({
  value,
  hrefFor,
  onChange,
}: {
  value: IssueView;
  hrefFor?: (view: IssueView) => string;
  onChange?: (view: IssueView) => void;
}) {
  const [, storeTeamView] = useStoredValue(TEAM_VIEW_KEY);
  return <Segmented label="View" value={value} options={ISSUE_VIEWS} hrefFor={hrefFor} onChange={hrefFor ? storeTeamView : onChange} />;
}
