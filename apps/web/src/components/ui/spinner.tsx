"use client";

import { cn } from "@/lib/utils";

const SIZE = { small: 16, medium: 24, large: 48 } as const;

function Spinner({
  size = "medium",
  className,
  ...props
}: React.ComponentProps<"span"> & { size?: keyof typeof SIZE }) {
  const px = SIZE[size];
  return (
    <span
      role="status"
      aria-label="Loading"
      data-slot="spinner"
      className={cn("inline-block text-muted-foreground", className)}
      {...props}
    >
      <svg width={px} height={px} viewBox="0 0 16 16" fill="none" className="animate-spin">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
        <path d="M15 8a7 7 0 0 0-7-7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export { Spinner };
