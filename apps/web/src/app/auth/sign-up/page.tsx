"use client";

import { useSearchParams } from "next/navigation";
import { redirect } from "next/navigation";

export default function SignUpPage() {
  const searchParams = useSearchParams();
  const invite = searchParams.get("invite");
  redirect(invite ? `/auth/sign-in?invite=${invite}` : "/auth/sign-in");
}
