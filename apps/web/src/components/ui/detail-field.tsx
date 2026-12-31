"use client";

import type { ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const NONE = "__none";

/** A value reads as plain text until it is hovered or focused; the margin is its padding and border. */
export const VALUE = "-mx-[9px] h-7 w-[calc(100%+18px)] rounded-sm border-transparent bg-transparent px-2 text-[13px] font-normal hover:bg-accent";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-8 grid-cols-[6rem_minmax(0,1fr)] items-center gap-2 @md:grid-cols-[4.75rem_minmax(0,1fr)]">
      <span className="text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

type Option = { value: string; label: string; icon?: ReactNode; hint?: string };

type PickProps = {
  label: string;
  value: string | undefined;
  options: Option[];
  /** What "none" is called; leave it out where a value is required. */
  empty?: string;
  disabled?: boolean;
  onChange: (value: string | null) => void;
};

/** One value out of a list. `unset` is what the button shows while there is none; otherwise it shows `empty`. */
export function Pick({
  label,
  value,
  options,
  empty,
  disabled,
  onChange,
  unset,
  size,
  className,
}: PickProps & { unset?: ReactNode; size?: "sm"; className?: string }) {
  const selected = options.find((o) => o.value === value);
  return (
    <Select value={value ?? NONE} disabled={disabled} onValueChange={(v) => onChange(v === NONE ? null : v)}>
      <SelectTrigger
        size={size}
        aria-label={`${label}: ${selected?.label ?? empty ?? value ?? "none"}`}
        className={className}
      >
        <span className={cn("flex min-w-0 flex-1 items-center gap-2 text-left", !selected && "text-muted-foreground")}>
          {!selected && unset ? (
            unset
          ) : (
            <>
              {selected?.icon}
              <span className="truncate">{selected?.label ?? empty ?? value}</span>
            </>
          )}
        </span>
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false} className="w-auto max-w-80">
        {empty && (
          <SelectItem value={NONE} label={empty}>
            {empty}
          </SelectItem>
        )}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} label={o.label}>
            {o.icon}
            <span className="truncate">{o.label}</span>
            {o.hint && <span className="text-xs text-muted-foreground">{o.hint}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function PickField(props: PickProps) {
  return (
    <Field label={props.label}>
      <Pick {...props} className={cn(VALUE, "[&>svg]:hidden hover:[&>svg]:block focus-visible:[&>svg]:block")} />
    </Field>
  );
}
