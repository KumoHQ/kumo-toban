"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { AccountLine } from "@/components/front-door/account-line";
import { FrontDoor, FrontDoorHeading } from "@/components/front-door/front-door";
import { Button, buttonVariants } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/utils";

const CAN = {
  viewer: "You will see everything in it, and change nothing.",
  member: "You will be able to create and change its issues, projects and cycles.",
  admin: "You will be able to change everything in it, and who is in it.",
};

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = React.use(params);
  const router = useRouter();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const invitation = useQuery(api.invitations.getByToken, isLoading ? "skip" : { token });
  const accept = useMutation(api.invitations.accept);
  // Stays on after joining: the invitation then reads as used while the workspace opens.
  const [isJoining, setIsJoining] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  if (invitation === undefined) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 aria-label="Loading" className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const signInHref = `/auth/sign-in?invite=${token}`;
  const footer = isAuthenticated && <AccountLine signInHref={signInHref} />;
  const end = (title: string, text: string, action: { href: string; label: string } = { href: "/", label: "Go to Kumo" }) => (
    <FrontDoor footer={footer}>
      <FrontDoorHeading title={title}>{text}</FrontDoorHeading>
      <Link href={action.href as any} className={buttonVariants({ variant: "outline", className: "mt-7" })}>
        {action.label}
      </Link>
    </FrontDoor>
  );

  if (!invitation) return end("This invitation does not exist", "Check that you have the whole link, or ask for a new one.");
  const { workspaceName, role, status, expiresAt, memberSlug } = invitation;

  if (!isJoining) {
    if (memberSlug) return end(`You are in ${workspaceName}`, "There is nothing left to accept.", { href: `/${memberSlug}/my-issues`, label: `Open ${workspaceName}` });
    if (status === "accepted") return end("This invitation was already used", `Each one works for one person. Ask an admin of ${workspaceName} for a new one.`);
    if (status === "revoked") return end("This invitation was withdrawn", `Ask an admin of ${workspaceName} if you still need it.`);
    if (status === "expired" || expiresAt <= Date.now()) {
      return end("This invitation has run out", `Invitations work for 7 days. Ask an admin of ${workspaceName} for a new one.`);
    }
  }

  async function join() {
    setIsJoining(true);
    setProblem(null);
    try {
      const { slug } = await accept({ token });
      router.push((slug ? `/${slug}/my-issues` : "/") as any);
    } catch (error) {
      setProblem(getErrorMessage(error, "You could not be added. Try again."));
      setIsJoining(false);
    }
  }

  return (
    <FrontDoor footer={footer}>
      <FrontDoorHeading title={`Join ${workspaceName}`}>
        They keep their work in Kumo, where every issue shows who has it now. {CAN[role]}
      </FrontDoorHeading>
      <div className="mt-7 grid justify-items-start gap-3">
        {isAuthenticated ? (
          <Button onClick={join} disabled={isJoining}>
            {isJoining && <Loader2 className="animate-spin" />}
            Join {workspaceName}
          </Button>
        ) : (
          <>
            <Link href={signInHref as any} className={buttonVariants()}>
              Sign in to join
            </Link>
            <p className="text-[13px] text-pretty text-muted-foreground">We email you a code. If you are new, the same step makes your account.</p>
          </>
        )}
        <p role="alert" className="text-[13px] text-destructive empty:hidden">
          {problem}
        </p>
      </div>
    </FrontDoor>
  );
}
