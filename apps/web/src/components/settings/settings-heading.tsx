import type { ReactNode } from "react";

/** The title of a settings page, what the page is for, and its one action. */
export function SettingsHeading({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-72">
        <h1 className="text-2xl leading-[31px] font-semibold text-balance">{title}</h1>
        {description && <p className="mt-1.5 text-sm leading-[22px] text-pretty text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}

/** One thing to do, in a `divide-y border-y` list: what it is, what it does, and its button. */
export function SettingsAction({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-6 py-4 text-[13px]">
      <div className="min-w-0 flex-1">
        <h2 className="font-medium">{title}</h2>
        <p className="mt-0.5 text-pretty text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}
