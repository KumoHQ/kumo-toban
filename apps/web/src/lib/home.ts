import { api } from "@kumo-toban/backend/convex/_generated/api";
import { cookies } from "next/headers";
import { fetchAuthQuery } from "@/lib/auth-server";

/** The workspace someone signed in was in last, or else their first. Undefined when they have none, a throw when that can't be told. */
export async function homeSlug(): Promise<string | undefined> {
  const last = (await cookies()).get("last-workspace-slug")?.value;
  let workspaces: { slug: string }[];
  try {
    workspaces = await fetchAuthQuery(api.workspaces.list, {});
  } catch (error) {
    if (last) return last; // the workspace checks for itself who may come in
    throw error;
  }
  return (workspaces.find((w) => w.slug === last) ?? workspaces[0])?.slug;
}
