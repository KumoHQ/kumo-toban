"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const lozengeVariants = cva(
  "inline-block max-w-full truncate rounded-sm px-1.5 py-0.5 text-xs font-medium align-middle first-letter:uppercase",
  {
    variants: {
      appearance: {
        default: "bg-[var(--lozenge-default-bg)] text-[var(--lozenge-default-text)]",
        inprogress: "bg-[var(--lozenge-inprogress-bg)] text-[var(--lozenge-inprogress-text)]",
        success: "bg-[var(--lozenge-success-bg)] text-[var(--lozenge-success-text)]",
        removed: "bg-[var(--lozenge-removed-bg)] text-[var(--lozenge-removed-text)]",
        moved: "bg-[var(--lozenge-moved-bg)] text-[var(--lozenge-moved-text)]",
        new: "bg-[var(--lozenge-new-bg)] text-[var(--lozenge-new-text)]",
      },
      isBold: { true: "", false: "" },
    },
    compoundVariants: [
      { isBold: true, appearance: "default", class: "bg-secondary text-secondary-foreground" },
      { isBold: true, appearance: "inprogress", class: "bg-[var(--information)] text-[var(--information-foreground)]" },
      { isBold: true, appearance: "success", class: "bg-[var(--success)] text-[var(--success-foreground)]" },
      { isBold: true, appearance: "removed", class: "bg-destructive text-destructive-foreground" },
      { isBold: true, appearance: "moved", class: "bg-[var(--warning)] text-[var(--warning-foreground)]" },
      { isBold: true, appearance: "new", class: "bg-[var(--discovery)] text-[var(--discovery-foreground)]" },
    ],
    defaultVariants: { appearance: "default", isBold: false },
  },
);

function Lozenge({
  className,
  appearance = "default",
  isBold = false,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof lozengeVariants>) {
  return (
    <span
      data-slot="lozenge"
      className={cn(lozengeVariants({ appearance, isBold }), className)}
      {...props}
    />
  );
}

export { Lozenge, lozengeVariants };
