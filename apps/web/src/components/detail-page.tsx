"use client";

import type { ReactNode } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

// What the pages of one issue, one project and one cycle share.

/** The two columns: the thing itself, and its details on the right. Details move above the body where there is one column. */
export const COLUMNS =
  "grid flex-1 grid-cols-1 [grid-template-areas:'head''details''body'] lg:grid-cols-[minmax(0,1fr)_312px] lg:grid-rows-[auto_1fr] lg:[grid-template-areas:'head_details''body_details']";
export const MAIN = "mx-auto w-full max-w-[832px] px-5 md:px-6";
export const DETAILS =
  "[grid-area:details] mx-auto flex w-full max-w-[832px] flex-col gap-5 px-5 pt-5 md:px-6 lg:sticky lg:top-[52px] lg:h-[calc(100svh-52px)] lg:overflow-y-auto lg:border-l lg:px-5";

/**
 * Where this is, its tabs, and what can be done with it. On a phone the tabs
 * take a line of their own, and the parent goes unless it is `onPhone`: the
 * way back where there is no other.
 */
export function DetailHeader({
  parent,
  name,
  note,
  tabs,
  children,
}: {
  parent?: { label: string; href: string; onPhone?: boolean };
  name: string;
  note?: ReactNode;
  tabs?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="@container/header z-20 flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b bg-background px-5 py-2 md:sticky md:top-0 md:h-[52px] md:flex-nowrap md:py-0">
      <div className="flex min-w-0 items-center gap-2 max-md:flex-1">
        <SidebarTrigger className="-ml-1 shrink-0" />
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap gap-2 text-[13px]">
            {parent && (
              <BreadcrumbItem className={cn("gap-2", !parent.onPhone && "max-sm:hidden")}>
                <BreadcrumbLink href={parent.href}>{parent.label}</BreadcrumbLink>
                <BreadcrumbSeparator />
              </BreadcrumbItem>
            )}
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate font-medium">{name}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        {note && <span className="shrink-0 text-[13px] text-muted-foreground max-lg:hidden">{note}</span>}
      </div>
      {tabs && <div className="max-md:order-last max-md:w-full">{tabs}</div>}
      <div className="ml-auto flex shrink-0 items-center gap-0.5">{children}</div>
    </header>
  );
}
