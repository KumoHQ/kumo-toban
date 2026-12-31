import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { ConvexError } from "convex/values"
import { isStaff } from "@kumo-toban/backend/convex/lib/platformRoles";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Extract a user-readable error message from any error.
 * Handles ConvexError (uses `.data`), standard Error, and unknown types.
 */
export function getErrorMessage(error: unknown, fallback = "Something went wrong"): string {
  if (error instanceof ConvexError) {
    return typeof error.data === "string" ? error.data : fallback;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

export function getInitials(name: string | undefined): string {
  if (!name) return "?";
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

/** Looks after every workspace, so sees them all and the dashboard over them. */
export function isPlatformStaff(user: { platformRole?: string } | null | undefined): boolean {
  return isStaff(user?.platformRole);
}
