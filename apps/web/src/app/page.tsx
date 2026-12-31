import { redirect } from "next/navigation";

import { isAuthenticated } from "@/lib/auth-server";
import { extensionHome } from "@/extensions/home";
import { homeSlug } from "@/lib/home";

export default async function HomePage() {
  const authenticated = await isAuthenticated();

  if (authenticated) {
    const elsewhere = await extensionHome();
    if (elsewhere) redirect(elsewhere as any);

    const slug = await homeSlug();
    redirect((slug ? `/${slug}/my-issues` : "/onboarding") as any);
  }

  redirect("/auth/sign-in");
}
