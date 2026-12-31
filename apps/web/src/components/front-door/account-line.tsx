"use client";

import type { ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { footerLink } from "@/components/front-door/front-door";

/** Who is signed in, for a FrontDoor's last line, with a way to be somebody else unless `children` offers something better. */
export function AccountLine({ signInHref = "/auth/sign-in", children }: { signInHref?: string; children?: ReactNode }) {
  const { data: session } = authClient.useSession();
  return (
    <>
      <span className="truncate">{session && `Signed in as ${session.user.email}`}</span>
      {children ?? (
        <button
          type="button"
          className={footerLink}
          // A full load: until the sign-out has settled, the sign-in page would send them straight back.
          onClick={() => authClient.signOut({ fetchOptions: { onSuccess: () => window.location.assign(signInHref) } })}
        >
          Use another account
        </button>
      )}
    </>
  );
}
