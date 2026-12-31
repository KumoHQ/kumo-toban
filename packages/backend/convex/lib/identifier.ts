import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/** Same shape teams.ts enforces for team identifiers. */
export const PREFIX_REGEX = /^[A-Z][A-Z0-9]{1,4}$/;

export const PREFIX_RULE =
  "2-5 uppercase alphanumeric characters starting with a letter";

/**
 * Best-effort prefix from a workspace name. "Blue Harbour" -> "BLUEH".
 *
 * Only a starting point: the derived value is often worse than what a human
 * would pick, so callers can override it.
 */
export function derivePrefix(name: string): string {
  return lettersOf(name) ?? "WS";
}

/** A Team's short name from its name. "Mobile" -> "MOBIL". */
export function deriveTeamIdentifier(name: string): string {
  return lettersOf(name) ?? "TEAM";
}

/** Up to five letters and digits of `name` that fit PREFIX_REGEX, or null when it has too few, as in "設計". */
function lettersOf(name: string): string | null {
  const cleaned = name.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const trimmed = cleaned.replace(/^[0-9]+/, "").slice(0, 5);
  return trimmed.length >= 2 ? trimmed : null;
}

/**
 * Why this prefix cannot be used, or null if it is free.
 *
 * A prefix may not match any team identifier anywhere: a workspace prefixed
 * "DEV" would mint a "DEV-1" indistinguishable from a legacy team-derived one.
 */
export async function prefixUnavailableReason(
  ctx: QueryCtx | MutationCtx,
  prefix: string,
): Promise<string | null> {
  if (!PREFIX_REGEX.test(prefix)) {
    return `Prefix must be ${PREFIX_RULE}`;
  }

  const teams = await ctx.db.query("teams").collect();
  if (teams.some((t) => t.identifier.toUpperCase() === prefix)) {
    return `"${prefix}" is already used as a team identifier`;
  }

  const clash = await ctx.db
    .query("workspaces")
    .withIndex("by_prefix", (q) => q.eq("prefix", prefix))
    .first();
  if (clash) {
    return `"${prefix}" is already used by another workspace`;
  }

  return null;
}

/**
 * Settle on a prefix at workspace creation.
 *
 * An explicit choice is honoured or rejected — never silently altered, since
 * the prefix is permanent once the workspace has an issue. A derived one falls
 * back to a numbered variant so creation cannot fail on a name collision.
 */
export async function pickWorkspacePrefix(
  ctx: MutationCtx,
  name: string,
  preferred?: string,
): Promise<string> {
  if (preferred !== undefined && preferred.trim() !== "") {
    const chosen = preferred.trim().toUpperCase();
    const reason = await prefixUnavailableReason(ctx, chosen);
    if (reason) throw new ConvexError(reason);
    return chosen;
  }

  const base = derivePrefix(name);
  if ((await prefixUnavailableReason(ctx, base)) === null) return base;

  // "CAMP" taken -> CAMP2, CAMP3... Deliberately dull; the creator can pass an
  // explicit prefix to get something better. Capped at 4 chars + digit so the
  // result still satisfies PREFIX_REGEX.
  const stem = base.slice(0, 4);
  for (let n = 2; n <= 9; n++) {
    const candidate = `${stem}${n}`;
    if ((await prefixUnavailableReason(ctx, candidate)) === null) {
      return candidate;
    }
  }
  throw new ConvexError(
    `Could not derive a free prefix from "${name}" — choose one explicitly`,
  );
}

/**
 * Allocate the next issue identifier for a workspace.
 *
 * Numbering runs per workspace rather than per team, which is what lets an
 * issue keep its name when it moves between teams. The returned identifier is
 * written onto the issue and never recomputed — see CONTEXT.md and
 * docs/adr/0001.
 */
export async function allocateIdentifier(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
): Promise<{ identifier: string; number: number }> {
  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) {
    throw new ConvexError("Workspace not found");
  }
  if (!workspace.prefix) {
    throw new ConvexError(
      "This workspace has no issue prefix yet — set one before creating issues",
    );
  }

  const number = (workspace.issueCounter ?? 0) + 1;
  await ctx.db.patch(workspaceId, { issueCounter: number });

  return { identifier: `${workspace.prefix}-${number}`, number };
}
