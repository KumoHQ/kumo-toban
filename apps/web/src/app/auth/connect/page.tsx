"use client";

import { Loader2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { FrontDoor, FrontDoorHeading } from "@/components/front-door/front-door";
import { Button } from "@/components/ui/button";
import { AppAccess } from "@/extensions/slots";
import { authClient } from "@/lib/auth-client";

const UNREACHABLE = "Kumo could not be reached. Check your connection and try again.";

type AppRequest = { app: string; returnsTo: string; email: string };

/** Null when the request is no longer open; throws when Kumo itself failed, so it may still be. */
async function call<T>(path: string, options: Parameters<typeof authClient.$fetch>[1]) {
  const { data, error } = await authClient.$fetch<T>(path, options);
  if (error && error.status >= 500) throw error;
  return data;
}

/** Where someone lets an app that connects over MCP use their account, or doesn't (docs/adr/0003). */
export default function ConnectAppPage() {
  const code = useSearchParams().get("consent_code");
  // null: there is nothing to answer.
  const [request, setRequest] = React.useState<AppRequest | null>();
  const [answer, setAnswer] = React.useState<{ accept: boolean; isSent: boolean } | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);

  React.useEffect(() => {
    call<AppRequest>("/mcp/consent", { query: { code: code ?? "" } }).then(setRequest, () => setProblem(UNREACHABLE));
  }, [code]);

  async function send(accept: boolean) {
    setAnswer({ accept, isSent: false });
    setProblem(null);
    try {
      const next = await call<{ redirectURI: string }>("/oauth2/consent", { method: "POST", body: { accept, consent_code: code } });
      if (!next) return setRequest(null);
      // An app on this computer opens beside this page, which then stays.
      setAnswer({ accept, isSent: true });
      window.location.assign(next.redirectURI);
    } catch {
      setAnswer(null);
      setProblem(UNREACHABLE);
    }
  }

  if (request === undefined && !problem) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 aria-label="Loading" className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!request) {
    return (
      <FrontDoor>
        <FrontDoorHeading title={problem ? "Something went wrong" : "There is nothing to answer here"}>
          {problem ?? "This request was already answered, is more than 10 minutes old, or was for another account. Start again from the app."}
        </FrontDoorHeading>
      </FrontDoor>
    );
  }

  if (answer?.isSent) {
    return (
      <FrontDoor>
        <FrontDoorHeading title={answer.accept ? `You allowed ${request.app}` : `You did not allow ${request.app}`}>
          Go back to the app to carry on. You can close this page.
        </FrontDoorHeading>
      </FrontDoor>
    );
  }

  return (
    <FrontDoor>
      <FrontDoorHeading title={`Let ${request.app} use your account?`}>
        You are signed in as <span className="font-medium break-words text-foreground">{request.email}</span>. If you allow it, this app can:
      </FrontDoorHeading>
      <ul className="mt-4 grid list-disc gap-1.5 pl-5 text-sm leading-[22px] text-pretty">
        <li>Read and change issues, projects and comments in every workspace you can open</li>
        <li>Do everything else you can do in Kumo, such as deleting issues</li>
        <AppAccess />
      </ul>
      <p className="mt-4 text-sm leading-[22px] text-pretty text-muted-foreground">
        The app chose its own name and Kumo has not checked it, so allow it only if you started this. You go back to{" "}
        <span className="font-medium break-all text-foreground">{request.returnsTo}</span> either way. You can disconnect it later in Settings, under Connected apps.
      </p>
      <div className="mt-7 grid justify-items-start gap-3">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => send(true)} disabled={!!answer}>
            {answer?.accept && <Loader2 className="animate-spin" />}
            Allow
          </Button>
          <Button variant="outline" onClick={() => send(false)} disabled={!!answer}>
            {answer?.accept === false && <Loader2 className="animate-spin" />}
            Don&apos;t allow
          </Button>
        </div>
        <p role="alert" className="text-[13px] text-destructive empty:hidden">
          {problem}
        </p>
      </div>
    </FrontDoor>
  );
}
