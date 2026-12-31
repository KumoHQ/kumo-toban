import { v } from "convex/values";
import { EXTENSION_ROLES } from "../extensions/roles";

/** What someone is on the whole server, whatever their role in each workspace. */
export const platformRoleValidator = v.union(
  v.literal("superadmin"), // owner of every workspace
  v.literal("staff"), // admin of every workspace, unless their membership says otherwise
  v.literal("client"), // only the workspaces they are a member of
  ...EXTENSION_ROLES.map((role) => v.literal(role)),
);

/** Staff and superadmins, who can open every workspace. */
export function isStaff(platformRole: string | null | undefined): boolean {
  return platformRole === "superadmin" || platformRole === "staff";
}
