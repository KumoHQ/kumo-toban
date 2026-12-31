"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { signInProblem } from "@kumo-toban/backend/convex/lib/signInProblem";
import { useConvexAuth, useQuery } from "convex/react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { FrontDoor, FrontDoorHeading } from "@/components/front-door/front-door";
import { ProductDemo, useProductDemo } from "@/components/front-door/product-demo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { safePath } from "@/lib/safe-path";

const CODE_LENGTH = 6;

export default function SignInPage() {
  const router = useRouter();
  const params = useSearchParams();
  const inviteToken = params.get("invite");
  // Someone is connecting an app to their account: it sent them here and waits for them (docs/adr/0003).
  const isForApp = params.has("client_id");
  const { isAuthenticated } = useConvexAuth();
  const invitation = useQuery(api.invitations.getByToken, inviteToken ? { token: inviteToken } : "skip");
  const demo = useProductDemo();

  const [email, setEmail] = React.useState("");
  const [isCodeSent, setIsCodeSent] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [problem, setProblem] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [isBusy, setIsBusy] = React.useState(false);

  const isLeaving = isAuthenticated && !isForApp;
  const goTo = safePath(params.get("redirect")) ?? (inviteToken ? `/invite/${encodeURIComponent(inviteToken)}` : "/");
  React.useEffect(() => {
    if (isLeaving) router.replace(goTo as any);
  }, [isLeaving, goTo, router]);

  /** Runs one request, and says what went wrong if it did. */
  async function attempt(request: () => Promise<{ error: { code?: string; status: number; message?: string } | null }>) {
    setIsBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const { error } = await request();
      if (error) setProblem(signInProblem(error));
      return !error;
    } catch {
      setProblem("Kumo could not be reached. Check your connection and try again.");
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  const sendCode = () => attempt(() => authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" }));

  async function signIn(otp: string) {
    if (isBusy) return;
    const isIn = await attempt(async () => {
      const { error } = await authClient.signIn.emailOtp({ email, otp });
      // For an app, better-auth also tries to answer the app from this request. That fails after it has signed the person in.
      const isInAnyway = error && isForApp && (await authClient.getSession()).data;
      return { error: isInAnyway ? null : error };
    });
    if (!isIn) setCode("");
    else if (isForApp) window.location.assign(`/api/auth/mcp/authorize${window.location.search}`);
  }

  if (isLeaving) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 aria-label="Signing in" className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const title = invitation ? `Sign in to join ${invitation.workspaceName}` : isForApp ? "Sign in to connect an app" : "Sign in to Kumo";
  const problemLine = (
    <p id="problem" role="alert" className="text-[13px] text-destructive empty:hidden">
      {problem}
    </p>
  );

  return (
    <FrontDoor
      footer={!inviteToken && !isForApp && "To join a workspace, ask its admin for an invitation."}
      picture={
        <div inert className="w-[1080px]">
          <ProductDemo demo={demo} />
        </div>
      }
    >
      {isCodeSent ? (
        <>
          <FrontDoorHeading title="Check your email">
            We sent a six-digit code to <span className="font-medium break-words text-foreground">{email}</span>. It works for 5 minutes.
          </FrontDoorHeading>
          <form
            className="mt-7 grid justify-items-start gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              signIn(code);
            }}
          >
            <Label htmlFor="code">Code</Label>
            <InputOTP
              id="code"
              maxLength={CODE_LENGTH}
              pattern={REGEXP_ONLY_DIGITS}
              value={code}
              onChange={setCode}
              onComplete={signIn}
              autoFocus
              aria-invalid={!!problem}
              aria-describedby="problem"
            >
              <InputOTPGroup>
                {Array.from({ length: CODE_LENGTH }, (_, i) => (
                  <InputOTPSlot key={i} index={i} />
                ))}
              </InputOTPGroup>
            </InputOTP>
            {problemLine}
            <p role="status" className="text-[13px] text-muted-foreground empty:hidden">
              {notice}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="submit" disabled={isBusy || code.length !== CODE_LENGTH}>
                {isBusy && <Loader2 className="animate-spin" />}
                Sign in
              </Button>
              <Button
                variant="ghost"
                disabled={isBusy}
                onClick={async () => {
                  if (await sendCode()) setNotice("We sent a new code. The old one no longer works.");
                }}
              >
                Send a new code
              </Button>
              <Button
                variant="ghost"
                disabled={isBusy}
                onClick={() => {
                  setIsCodeSent(false);
                  setCode("");
                  setProblem(null);
                  setNotice(null);
                }}
              >
                Use another email
              </Button>
            </div>
          </form>
        </>
      ) : (
        <>
          <FrontDoorHeading title={title}>
            {isForApp
              ? "An app is asking to use your account. Once you are signed in, you choose whether to let it."
              : "We email you a code, so there is no password. If you are new, the same step makes your account."}
          </FrontDoorHeading>
          <form
            className="mt-7 grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await sendCode()) setIsCodeSent(true);
            }}
          >
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              autoFocus
              aria-invalid={!!problem}
              aria-describedby="problem"
              className="h-10"
            />
            {problemLine}
            <Button type="submit" disabled={isBusy} className="mt-2 justify-self-start">
              {isBusy && <Loader2 className="animate-spin" />}
              Email me a code
            </Button>
          </form>
        </>
      )}
    </FrontDoor>
  );
}
