import { cn } from "@/lib/utils";

/** Kumo's logo: the phone app's icon (apps/mobile/assets/icon.png). The same in both themes; the caller gives the size. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="-15.9 -63.6 222.8 222.8" className={cn("shrink-0 rounded-[22.4%] bg-linear-to-b from-[#ffd456] to-[#ffbc0a]", className)} aria-hidden fill="#14222b">
      <circle cx="55" cy="60" r="30" />
      <circle cx="98" cy="42" r="38" />
      <circle cx="139" cy="63" r="27" />
      <rect x="55" y="50" width="84" height="40" />
    </svg>
  );
}
