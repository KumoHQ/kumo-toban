import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";

export function Mark() {
  return (
    <div className="flex items-center gap-3 text-base font-semibold">
      <Logo className="size-9" />
      Kumo Toban
    </div>
  );
}

/**
 * The frame of a page outside a workspace: the mark, one thing to do in the
 * middle, and a quiet last line. `picture` shows beside it where there is room.
 */
export function FrontDoor({ children, footer, picture }: { children: ReactNode; footer?: ReactNode; picture?: ReactNode }) {
  const column = (
    <main className="mx-auto flex min-h-svh w-full max-w-[600px] flex-col justify-between gap-10 px-5 py-8 sm:px-[72px]">
      <Mark />
      <div>{children}</div>
      {/* Keeps its line when empty, so the middle stays in the middle. */}
      <footer className="flex min-h-[18px] flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[13px] text-muted-foreground">{footer}</footer>
    </main>
  );
  if (!picture) return column;
  return (
    <div className="flex">
      <div className="w-full lg:w-[600px] lg:shrink-0">{column}</div>
      <div className="sticky top-0 h-svh min-w-0 flex-1 overflow-hidden bg-sidebar max-lg:hidden">
        <div className="absolute top-[14%] left-[72px]">{picture}</div>
      </div>
    </div>
  );
}

export function FrontDoorHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <h1 className="text-2xl leading-[31px] font-semibold tracking-[-0.015em] text-balance break-words">{title}</h1>
      {children && <p className="mt-1.5 text-sm leading-[22px] text-pretty text-muted-foreground">{children}</p>}
    </>
  );
}

/** For the actions in the last line. */
export const footerLink = "cursor-pointer rounded-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none";
