"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useWorkspace } from "@/components/workspace-provider";

/** On a small screen this is the menu, which the layout draws. From 1024px a page fits beside it, so it opens one. */
export default function SettingsPage() {
  const { slug, role } = useWorkspace();
  const router = useRouter();
  const first = role === "admin" || role === "owner" ? "general" : "profile";

  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const open = () => {
      if (wide.matches) router.replace(`/${slug}/settings/${first}`);
    };
    open();
    wide.addEventListener("change", open);
    return () => wide.removeEventListener("change", open);
  }, [router, slug, first]);

  return null;
}
