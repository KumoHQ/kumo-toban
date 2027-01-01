"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { Lock } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { DetailHeader } from "@/components/detail-page";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { useWorkspace } from "@/components/workspace-provider";
import { cn } from "@/lib/utils";

/** `forAll`: not only for admins. */
type Page = { label: string; path: string; forAll?: boolean };

const WORKSPACE_PAGES: Page[] = [
  { label: "General", path: "general" },
  { label: "Members", path: "members" },
  { label: "Labels", path: "labels", forAll: true },
  { label: "Issue templates", path: "templates", forAll: true },
  { label: "Environments", path: "environments" },
  { label: "GitHub", path: "github" },
  { label: "Slack", path: "slack" },
  { label: "AI agents", path: "ai-agents", forAll: true },
  { label: "API keys", path: "api-keys" },
];

const TEAM_TABS = [
  { value: "", label: "General" },
  { value: "/workflow", label: "Workflow" },
  { value: "/members", label: "Members" },
];

/** The menu beside the page. Below 1024px the menu is the page at /settings, and the others link back to it. */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  const { workspaceId, slug, role } = useWorkspace();
  const isAdmin = role === "admin" || role === "owner";
  const teams = useQuery(api.teams.list, { workspaceId });

  const base = `/${slug}/settings`;
  const [section = "", teamId, tab] = usePathname().slice(base.length + 1).split("/");
  const path = teamId ? `${section}/${teamId}` : section;

  const groups: { label: string; pages: Page[] }[] = [
    { label: "Workspace", pages: WORKSPACE_PAGES },
    { label: "Teams", pages: [{ label: "All teams", path: "teams" }, ...(teams ?? []).map((t) => ({ label: t.name, path: `teams/${t._id}` }))] },
    {
      label: "You",
      pages: [
        { label: "Profile", path: "profile", forAll: true },
        { label: "Connected apps", path: "apps", forAll: true },
      ],
    },
  ];
  const pages = groups.flatMap((g) => g.pages);
  const isLocked = !isAdmin && !!section && !pages.some((p) => p.forAll && p.path === path);

  return (
    <div className="flex flex-1 flex-col">
      <DetailHeader
        parent={section ? { label: "Settings", href: base, onPhone: true } : undefined}
        name={section ? (pages.find((p) => p.path === path)?.label ?? "Team") : "Settings"}
        tabs={
          teamId &&
          !isLocked && (
            <Segmented
              label="Team settings"
              value={tab ? `/${tab}` : ""}
              options={TEAM_TABS}
              hrefFor={(value) => `${base}/${path}${value}`}
            />
          )
        }
      />
      <div className="flex flex-1">
        <nav
          aria-label="Settings"
          className={cn(
            "flex w-full flex-col gap-5 px-3 pt-6 pb-10 lg:sticky lg:top-[52px] lg:h-[calc(100svh-52px)] lg:w-[216px] lg:shrink-0 lg:overflow-y-auto lg:border-r",
            section && "max-lg:hidden",
          )}
        >
          {groups.map((group) => {
            const visible = group.pages.filter((p) => isAdmin || p.forAll);
            if (visible.length === 0) return null;
            return (
              <div key={group.label} className="flex flex-col gap-0.5">
                <h2 className="px-2.5 pb-1.5 text-xs font-medium text-muted-foreground">{group.label}</h2>
                {visible.map((page) => (
                  <Link
                    key={page.path}
                    href={`${base}/${page.path}` as any}
                    aria-current={page.path === path ? "page" : undefined}
                    className="flex h-8 shrink-0 items-center rounded-md px-2.5 text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset aria-[current]:bg-muted aria-[current]:font-medium aria-[current]:text-foreground max-lg:h-10 max-lg:text-sm"
                  >
                    <span className="truncate">{page.label}</span>
                  </Link>
                ))}
              </div>
            );
          })}
        </nav>
        <div className={cn("min-w-0 flex-1", !section && "max-lg:hidden")}>
          <div className="@container mx-auto w-full max-w-[800px] px-5 pt-7 pb-16">
            {isLocked ? (
              <EmptyState icon={Lock} title="Only admins can change this" description="Ask an admin of this workspace if something here has to change." />
            ) : (
              children
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
