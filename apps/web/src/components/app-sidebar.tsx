"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import {
  BarChart3,
  CircleUser,
  FileText,
  Inbox,
  Layers,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/workspace-provider";
import { WorkspaceSwitcher } from "@/components/workspace-switcher";
import { useCreateIssue } from "@/components/create-issue-context";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { TEAM_VIEW_KEY } from "@/components/issues/list-board-switch";
import { useStoredValue } from "@/hooks/use-stored-value";
import { useTheme } from "next-themes";
import { authClient } from "@/lib/auth-client";
import { isPlatformStaff } from "@/lib/utils";
import { CreateViewDialog } from "@/components/views/create-view-dialog";

export function AppSidebar() {
  const pathname = usePathname();
  const { workspaceId, slug, role } = useWorkspace();
  const { setOpenMobile } = useSidebar();
  const [teamView] = useStoredValue(TEAM_VIEW_KEY);
  const [createViewOpen, setCreateViewOpen] = React.useState(false);

  const teams = useQuery(api.teams.list, { workspaceId });
  const unread = useQuery(api.notifications.getUnreadCount, { workspaceId })?.count ?? 0;
  const views = useQuery(api.views.list, { workspaceId });
  const currentUser = useQuery(api.auth.getCurrentUser);

  const isAdmin = role === "admin" || role === "owner";

  return (
    <>
      <Sidebar collapsible="icon">
        {/* On a phone the sidebar covers the page, so following a link closes it. */}
        <div
          className="contents"
          onClick={(e) => {
            if ((e.target as Element).closest("a")) setOpenMobile(false);
          }}
        >
          <SidebarHeader className="pb-1">
            <SidebarMenu>
              <SidebarMenuItem>
                <WorkspaceSwitcher />
              </SidebarMenuItem>
            </SidebarMenu>
            <SearchAndCreate />
          </SidebarHeader>

          <SidebarContent className="pb-2">
            <SidebarGroup className="pt-1.5">
              <SidebarMenu>
                {isPlatformStaff(currentUser) && <NavLink href={`/${slug}/dashboard`} label="Dashboard" icon={LayoutDashboard} />}
                <NavLink href={`/${slug}/inbox`} label="Inbox" icon={Inbox}>
                  {unread > 0 && (
                    <span className="ml-auto font-normal text-foreground tabular-nums">
                      {unread > 99 ? "99+" : unread}
                      <span className="sr-only"> unread</span>
                    </span>
                  )}
                </NavLink>
                <NavLink href={`/${slug}/my-issues`} label="My issues" icon={CircleUser} />
              </SidebarMenu>
            </SidebarGroup>

            <SidebarGroup>
              <SidebarGroupLabel>Teams</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {!teams && (
                    <>
                      <SidebarMenuSkeleton showIcon />
                      <SidebarMenuSkeleton showIcon />
                    </>
                  )}
                  {teams?.map((team) => {
                    const base = `/${slug}/team/${team._id}`;
                    return (
                      <SidebarMenuItem key={team._id}>
                        <SidebarMenuButton
                          render={<Link href={`${base}/${teamView === "board" ? "board" : "issues"}` as any} />}
                          isActive={pathname.startsWith(`${base}/`)}
                          tooltip={team.name}
                        >
                          <span
                            aria-hidden
                            className="flex size-4 shrink-0 items-center justify-center rounded-sm bg-muted-foreground text-[10px] leading-none font-semibold text-sidebar"
                          >
                            {team.name.charAt(0).toUpperCase()}
                          </span>
                          <span>{team.name}</span>
                        </SidebarMenuButton>
                        {isAdmin && (
                          <SidebarMenuAction
                            showOnHover
                            render={<Link href={`/${slug}/settings/teams/${team._id}` as any} />}
                            aria-label={`${team.name} settings`}
                            title={`${team.name} settings`}
                          >
                            <Settings />
                          </SidebarMenuAction>
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            <SidebarGroup>
              <SidebarGroupLabel>Workspace</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <NavLink href={`/${slug}/projects`} label="Projects" icon={Layers} />
                  <NavLink href={`/${slug}/cycles`} label="Cycles" icon={RefreshCw} />
                  <NavLink href={`/${slug}/analytics`} label="Analytics" icon={BarChart3} />
                  <NavLink href={`/${slug}/documents`} label="Documents" icon={FileText} />
                  <NavLink href={`/${slug}/ai-chat`} label="AI chat" icon={Sparkles} />
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            <SidebarGroup>
              <SidebarGroupLabel>Views</SidebarGroupLabel>
              <SidebarGroupAction aria-label="New view" title="New view" onClick={() => setCreateViewOpen(true)}>
                <Plus />
              </SidebarGroupAction>
              <SidebarGroupContent>
                <SidebarMenu>
                  {views?.map((view) => (
                    <SidebarMenuItem key={view._id}>
                      <SidebarMenuButton
                        render={<Link href={`/${slug}/views/${view._id}` as any} />}
                        isActive={pathname === `/${slug}/views/${view._id}`}
                        tooltip={view.name}
                      >
                        <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
                          <span className="size-2 rounded-full" style={{ backgroundColor: view.color }} />
                        </span>
                        <span className="truncate">{view.name}</span>
                        {view.team && (
                          <span className="ml-auto shrink-0 text-[11px] font-normal">{view.team.identifier}</span>
                        )}
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>

          <SidebarFooter>
            <SidebarMenu>{currentUser && <Me user={currentUser} />}</SidebarMenu>
          </SidebarFooter>
        </div>
      </Sidebar>

      <CreateViewDialog open={createViewOpen} onOpenChange={setCreateViewOpen} />
    </>
  );
}

/** A page of the workspace. It stays current on the pages below it. */
function NavLink({
  href,
  label,
  icon: Icon,
  children,
}: {
  href: string;
  label: string;
  icon: React.ElementType;
  children?: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href={href as any} />}
        isActive={pathname === href || pathname.startsWith(`${href}/`)}
        tooltip={label}
      >
        <Icon />
        <span>{label}</span>
        {children}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function SearchAndCreate() {
  const { openCreateIssue } = useCreateIssue();
  const { setOpenMobile } = useSidebar();
  return (
    <div className="flex items-center gap-1.5 group-data-[collapsible=icon]:flex-col">
      <button
        type="button"
        aria-label="Search or jump to"
        title="Search or jump to (⌘K)"
        onClick={() => {
          setOpenMobile(false);
          document.dispatchEvent(new CustomEvent("open-command-palette"));
        }}
        className="flex h-7.5 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md bg-card px-2 text-left text-[13px] text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:flex-none"
      >
        <Search className="size-4 shrink-0" />
        <span className="flex-1 truncate group-data-[collapsible=icon]:hidden">Search or jump to</span>
        <kbd className="rounded-sm bg-accent px-1 py-0.5 font-sans text-[11px] leading-none group-data-[collapsible=icon]:hidden">
          ⌘K
        </kbd>
      </button>
      <Button
        size="icon"
        aria-label="New issue"
        title="New issue (C)"
        className="size-7.5 group-data-[collapsible=icon]:size-8"
        onClick={() => {
          setOpenMobile(false);
          openCreateIssue();
        }}
      >
        <Plus />
      </Button>
    </div>
  );
}

function Me({ user }: { user: { _id: string; name?: string; email: string; avatarUrl?: string } }) {
  const router = useRouter();
  const { slug } = useWorkspace();
  const { theme, setTheme } = useTheme();
  const settings = `/${slug}/settings`;
  const name = user.name ?? user.email;

  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger render={<SidebarMenuButton size="lg" tooltip={name} aria-label={`${name}, your menu`} />}>
          <PersonAvatar person={{ ...user, name }} solid className="size-6 text-[10px]" />
          <span className="truncate text-foreground">{name}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="min-w-52">
          <DropdownMenuItem onClick={() => router.push(settings as any)}>
            <Settings />
            Settings
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Sun />
              Theme
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
                <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">System</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() =>
              authClient.signOut({ fetchOptions: { onSuccess: () => router.push("/auth/sign-in" as any) } })
            }
          >
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SidebarMenuAction render={<Link href={settings as any} />} aria-label="Settings" title="Settings">
        <Settings />
      </SidebarMenuAction>
    </SidebarMenuItem>
  );
}
