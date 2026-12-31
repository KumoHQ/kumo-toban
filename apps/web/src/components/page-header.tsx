"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { SidebarTrigger } from "@/components/ui/sidebar";

export type Crumb = { label: string; href?: string };

function PageHeader({
  title,
  breadcrumbs,
  description,
  beside,
  actions,
  className,
}: {
  title: string;
  breadcrumbs?: Crumb[];
  description?: string;
  /** Next to the title, e.g. which part of the page to show. */
  beside?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("@container/header border-b px-5 pt-2.5 pb-[9px]", className)}>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <Breadcrumb className="mb-1">
          <BreadcrumbList>
            {breadcrumbs.map((c, i) => {
              const last = i === breadcrumbs.length - 1;
              return (
                <BreadcrumbItem key={`${c.label}-${i}`}>
                  {c.href && !last ? (
                    <BreadcrumbLink href={c.href}>{c.label}</BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage>{c.label}</BreadcrumbPage>
                  )}
                  {!last && <BreadcrumbSeparator />}
                </BreadcrumbItem>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        {/* With something beside it, the title keeps its room and the actions go to the next line. */}
        <div className={cn("flex min-h-8 min-w-0 flex-1 items-center gap-2", beside ? "basis-auto" : "basis-40")}>
          <SidebarTrigger className="-ml-1 shrink-0" />
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight">{title}</h1>
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {beside}
        </div>
        {actions && <div className="flex min-w-0 flex-wrap items-center gap-1.5">{actions}</div>}
      </div>
    </div>
  );
}

export { PageHeader };
