import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { PersonAvatar } from "@/components/issues/crew-strip";

/** A person at the start of a settings row: picture, name and email. */
export function PersonLine({ user }: { user: { _id: Id<"users">; name?: string; email: string; avatarUrl?: string } }) {
  return (
    <>
      <PersonAvatar person={{ ...user, name: user.name ?? user.email }} className="size-6 text-[10px]" />
      {/* One line high: an email with less than 7rem left wraps out of sight. */}
      <span className="flex h-[18px] min-w-0 flex-1 flex-wrap gap-x-2.5 overflow-hidden text-[13px] leading-[18px]">
        <span className="max-w-full truncate font-medium">{user.name ?? user.email}</span>
        {user.name && <span className="min-w-28 flex-1 truncate text-muted-foreground">{user.email}</span>}
      </span>
    </>
  );
}
