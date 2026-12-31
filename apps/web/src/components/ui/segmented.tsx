"use client";

import Link from "next/link";
import type { ElementType } from "react";
import { cn } from "@/lib/utils";

type Option<T extends string> = { value: T; label: string; icon?: ElementType };

/**
 * A row of choices with one chosen. Pass `hrefFor` where each choice has its
 * own address, `onChange` where it does not. Labels beside an icon go away in
 * a narrow `@container/header`.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  hrefFor,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  hrefFor?: (value: T) => string;
  onChange?: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex h-8 w-fit shrink-0 items-center rounded-lg bg-muted p-0.5", className)}>
      {options.map(({ value: option, label: name, icon: Icon }) => {
        const isCurrent = option === value;
        const style = cn(
          "flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          isCurrent && "bg-card text-foreground shadow-raised",
        );
        const content = (
          <>
            {Icon && <Icon className="size-4" />}
            <span className={cn(Icon && "@max-3xl/header:sr-only")}>{name}</span>
          </>
        );
        return hrefFor ? (
          <Link
            key={option}
            href={hrefFor(option) as any}
            onClick={() => onChange?.(option)}
            aria-current={isCurrent ? "page" : undefined}
            className={style}
          >
            {content}
          </Link>
        ) : (
          <button key={option} type="button" aria-pressed={isCurrent} onClick={() => onChange?.(option)} className={style}>
            {content}
          </button>
        );
      })}
    </div>
  );
}
