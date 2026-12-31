import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/auth-server";
import { homeSlug } from "@/lib/home";

/** The dashboard's address before it became a page of the workspace. */
export default async function OldDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [key, values] of Object.entries(await searchParams)) {
    for (const value of [values ?? []].flat()) params.append(key, value);
  }
  if (!(await isAuthenticated())) redirect(`/auth/sign-in?${new URLSearchParams({ redirect: `/dashboard?${params}` })}` as any);
  const slug = await homeSlug();
  redirect((slug ? `/${slug}/dashboard?${params}` : "/") as any);
}
