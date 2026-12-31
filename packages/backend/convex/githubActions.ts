"use node";

/**
 * GitHub integration actions.
 *
 * Actions run in the Node.js runtime and can call external APIs (GitHub)
 * as well as internal queries/mutations via ctx.runQuery / ctx.runMutation.
 */

import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const GITHUB_API = "https://api.github.com";

// Valid GitHub owner/repo name patterns
const OWNER_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]*[a-zA-Z0-9])?$/;
const REPO_REGEX = /^[a-zA-Z0-9._-]+$/;

// ─── Helpers ────────────────────────────────────────────────────────────────

async function githubFetch<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${GITHUB_API}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub API error (${res.status}): ${body}`);
  }

  return res.json() as Promise<T>;
}

/**
 * Resolve the current user from the auth identity and verify admin access
 * to the workspace. Returns the user record.
 */
async function resolveAndAuthorize(
  ctx: { auth: { getUserIdentity: () => Promise<{ email?: string } | null> }; runQuery: Function },
  workspaceId: Id<"workspaces">,
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity?.email) {
    throw new ConvexError("Not authenticated");
  }

  const user = await ctx.runQuery(internal.githubTokens.getUserByEmail, {
    email: identity.email,
  });
  if (!user) {
    throw new ConvexError("User not found");
  }

  // Verify admin access to the workspace
  await ctx.runQuery(internal.githubTokens.checkWorkspaceAdmin, {
    workspaceId,
    userId: user._id,
  });

  return user;
}

// ─── Actions ────────────────────────────────────────────────────────────────

/**
 * Validate a GitHub PAT and save it for the workspace.
 *
 * Calls GitHub GET /user to verify the token is valid and extract the
 * authenticated user's login and avatar. Then stores the token via an
 * internal mutation.
 *
 * Requires admin+ role.
 */
export const saveToken = action({
  args: {
    workspaceId: v.id("workspaces"),
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await resolveAndAuthorize(ctx, args.workspaceId);

    // Validate the token against GitHub
    let githubUser: { login: string; avatar_url: string };
    try {
      githubUser = await githubFetch<{ login: string; avatar_url: string }>("/user", args.token);
    } catch {
      throw new ConvexError(
        "Invalid GitHub token. Make sure the token has not expired and has the 'repo' scope.",
      );
    }

    // Build token prefix for display (e.g., "ghp_ABCDEF...")
    const tokenPrefix = args.token.substring(0, 10);

    // Save to Convex via internal mutation
    await ctx.runMutation(internal.githubTokens.saveTokenInternal, {
      workspaceId: args.workspaceId,
      token: args.token,
      tokenPrefix,
      ownerLogin: githubUser.login,
      avatarUrl: githubUser.avatar_url,
      addedBy: user._id,
    });

    return {
      ownerLogin: githubUser.login,
      avatarUrl: githubUser.avatar_url,
    };
  },
});

/**
 * Validate a GitHub repo and add it to the workspace.
 *
 * Calls GitHub GET /repos/{owner}/{repo} to verify the repo exists and the
 * workspace's token has access. Then stores the repo via an internal mutation.
 *
 * Requires admin+ role.
 */
export const addRepository = action({
  args: {
    workspaceId: v.id("workspaces"),
    owner: v.string(),
    repo: v.string(),
  },
  handler: async (ctx, args): Promise<{
    repoId: Id<"githubRepositories">;
    fullName: string;
    description: string | null;
    isPrivate: boolean;
    defaultBranch: string;
    language: string | null;
  }> => {
    const user = await resolveAndAuthorize(ctx, args.workspaceId);

    // Validate input format
    if (!OWNER_REGEX.test(args.owner) || !REPO_REGEX.test(args.repo)) {
      throw new ConvexError("Invalid repository owner or name format");
    }

    // Get the stored token for this workspace
    const tokenRecord = await ctx.runQuery(
      internal.githubTokens.getTokenInternal,
      { workspaceId: args.workspaceId },
    );

    if (!tokenRecord) {
      throw new ConvexError("No GitHub token configured for this workspace. Add a token first.");
    }

    // Validate the repo exists and token has access
    type RepoResponse = {
      id: number;
      name: string;
      full_name: string;
      default_branch: string;
      description: string | null;
      private: boolean;
      html_url: string;
      language: string | null;
      owner: { login: string };
    };

    let repoData: RepoResponse;

    try {
      repoData = await githubFetch<RepoResponse>(
        `/repos/${args.owner}/${args.repo}`,
        tokenRecord.token,
      );
    } catch {
      throw new ConvexError(
        `Cannot access repository "${args.owner}/${args.repo}". Check that the repository exists and your token has access.`,
      );
    }

    // Save to Convex via internal mutation
    const repoId: Id<"githubRepositories"> = await ctx.runMutation(
      internal.githubRepositories.addInternal,
      {
        workspaceId: args.workspaceId,
        githubId: repoData.id,
        owner: repoData.owner.login,
        name: repoData.name,
        fullName: repoData.full_name,
        defaultBranch: repoData.default_branch,
        description: repoData.description ?? undefined,
        isPrivate: repoData.private,
        url: repoData.html_url,
        language: repoData.language ?? undefined,
        addedBy: user._id,
      },
    );

    return {
      repoId,
      fullName: repoData.full_name,
      description: repoData.description,
      isPrivate: repoData.private,
      defaultBranch: repoData.default_branch,
      language: repoData.language,
    };
  },
});
