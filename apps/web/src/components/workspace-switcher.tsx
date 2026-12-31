"use client";

import * as React from "react";
import { useQuery } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useRouter } from "next/navigation";
import { ChevronDown, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenuButton,
} from "@/components/ui/sidebar";
import { useWorkspace } from "@/components/workspace-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export function WorkspaceSwitcher() {
  const router = useRouter();
  const { workspace } = useWorkspace();
  const workspaces = useQuery(api.workspaces.list);
  const canCreateWorkspace = useQuery(api.workspaces.canCreate);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            size="lg"
            aria-label={`${workspace.name}, switch workspace`}
            className="font-semibold text-foreground data-open:bg-sidebar-accent"
          />
        }
      >
        <Avatar className="size-6 rounded-md">
          {workspace.logoUrl && <AvatarImage src={workspace.logoUrl} />}
          <AvatarFallback className="rounded-md bg-sidebar-primary text-sidebar-primary-foreground text-xs font-semibold">
            {workspace.name.charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <span className="flex-1 truncate">{workspace.name}</span>
        <ChevronDown className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-64"
        align="start"
      >
        {workspaces === undefined ? (
          <div className="p-2">
            <Skeleton className="h-8 w-full" />
          </div>
        ) : (
          workspaces.map((ws: { _id: string; name: string; slug: string; logoUrl?: string | null } | null) => {
            if (!ws) return null;
            return (
              <DropdownMenuItem
                key={ws._id}
                onClick={() => router.push(`/${ws.slug}/my-issues`)}
              >
                <Avatar className="size-6 rounded-md">
                  {ws.logoUrl && <AvatarImage src={ws.logoUrl} />}
                  <AvatarFallback className="rounded-md bg-sidebar-primary text-sidebar-primary-foreground text-xs font-semibold">
                    {ws.name.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="truncate">{ws.name}</span>
              </DropdownMenuItem>
            );
          })
        )}
        {canCreateWorkspace && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => router.push("/onboarding?new=true")}>
              <Plus className="text-muted-foreground" />
              <span>Create workspace</span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
