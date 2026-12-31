"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { derivePrefix } from "@kumo-toban/backend/convex/lib/identifier";
import { ROLES, type Role } from "@kumo-toban/backend/convex/lib/roles";
import { WORKSPACE_TEMPLATES, workflowFor } from "@kumo-toban/backend/convex/lib/workspaceTemplates";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { AccountLine } from "@/components/front-door/account-line";
import { FrontDoor, FrontDoorHeading, footerLink } from "@/components/front-door/front-door";
import { WorkspacePreview } from "@/components/onboarding/workspace-preview";
import { RoleCards } from "@/components/settings/role-cards";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { getErrorMessage } from "@/lib/utils";

const TEMPLATE = WORKSPACE_TEMPLATES[0]!;

/** "Salt N' Pepper" -> "salt-n-pepper". Keeps a last hyphen, so that one can be typed. */
function toSlug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-/, "")
    .slice(0, 50);
}

export default function OnboardingPage() {
  const router = useRouter();
  const isAnother = useSearchParams().get("new") === "true";
  const { isLoading, isAuthenticated } = useConvexAuth();
  // Until the sign-in has settled these answer as if nobody were signed in.
  const signedIn = isAuthenticated ? {} : "skip";
  const workspaces = useQuery(api.workspaces.list, signedIn);
  const canCreate = useQuery(api.workspaces.canCreate, signedIn);
  const { data: session } = authClient.useSession();
  // The queries above change as soon as the workspace is there. By then the form is on its way to it.
  const [isSaving, setIsSaving] = React.useState(false);

  const first = workspaces?.[0];
  const isLeaving = !isLoading && !isSaving && (!isAuthenticated || (first !== undefined && canCreate !== undefined && !(isAnother && canCreate)));
  const goTo = !isAuthenticated ? "/auth/sign-in" : `/${first?.slug}/my-issues`;
  React.useEffect(() => {
    if (isLeaving) router.replace(goTo as any);
  }, [isLeaving, goTo, router]);

  if (isLeaving || !workspaces || canCreate === undefined) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 aria-label="Loading" className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const account = session?.user.email;
  const footer = (
    <AccountLine>
      {first && (
        <Link href="/" className={footerLink}>
          Back to your workspace
        </Link>
      )}
    </AccountLine>
  );

  if (!canCreate && !isSaving) {
    return (
      <FrontDoor footer={footer}>
        <FrontDoorHeading title="You are not in a workspace yet">
          Ask an admin of the workspace to invite {account ?? "you"}. It opens here as soon as they have.
        </FrontDoorHeading>
      </FrontDoor>
    );
  }
  return <Setup footer={footer} isSaving={isSaving} onSavingChange={setIsSaving} />;
}

function Setup({
  footer,
  isSaving,
  onSavingChange,
}: {
  footer: React.ReactNode;
  isSaving: boolean;
  onSavingChange: (isSaving: boolean) => void;
}) {
  const router = useRouter();
  const createWorkspace = useMutation(api.workspaces.create);
  const [name, setName] = React.useState("");
  // Null follows the name.
  const [ownSlug, setOwnSlug] = React.useState<string | null>(null);
  const [ownPrefix, setOwnPrefix] = React.useState<string | null>(null);
  const [teamName, setTeamName] = React.useState("");
  const [roles, setRoles] = React.useState<Role[]>(ROLES);
  const [isTemplate, setIsTemplate] = React.useState(false);

  const slug = (ownSlug ?? toSlug(name)).replace(/-$/, "");
  const prefix = ownPrefix ?? (name.trim() ? derivePrefix(name) : "");
  const check = useQuery(api.workspaces.checkPrefix, prefix.length >= 2 ? { prefix } : "skip");
  const prefixProblem = check && !check.available ? check.reason : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSavingChange(true);
    try {
      const { teamId } = await createWorkspace({
        name: name.trim(),
        slug,
        prefix,
        ...(isTemplate ? { templateId: TEMPLATE.id } : { teamName: teamName.trim(), roles }),
      });
      router.push((teamId ? `/${slug}/team/${teamId}/issues` : `/${slug}/my-issues`) as any);
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to create the workspace"));
      onSavingChange(false);
    }
  }

  return (
    <FrontDoor
      footer={footer}
      picture={
        <WorkspacePreview
          name={name.trim() || "Your workspace"}
          issueKey={prefix || "KEY"}
          teams={isTemplate ? TEMPLATE.teams : [{ name: teamName.trim() || "Your team", workflowStates: workflowFor(roles) }]}
        />
      }
    >
      <FrontDoorHeading title="Set up your workspace">You can change the names and the states later in Settings.</FrontDoorHeading>
      <form onSubmit={handleSubmit} className="mt-7 grid gap-5">
        <div className="grid gap-2">
          <Label htmlFor="workspace-name">Workspace name</Label>
          <Input id="workspace-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="organization" className="h-10" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="workspace-slug">Web address</Label>
          <InputGroup className="h-10">
            <InputGroupAddon className="pr-0 pl-2.5 font-normal">{window.location.host}/</InputGroupAddon>
            <InputGroupInput
              id="workspace-slug"
              value={ownSlug ?? toSlug(name)}
              onChange={(e) => setOwnSlug(toSlug(e.target.value))}
              required
              minLength={2}
              autoComplete="off"
              spellCheck={false}
              className="h-full pl-0!"
            />
          </InputGroup>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_160px]">
          <Label htmlFor="team-name">First team</Label>
          <Label htmlFor="workspace-prefix">Issue key</Label>
          <Input
            id="team-name"
            value={isTemplate ? `${TEMPLATE.teams.length} teams` : teamName}
            onChange={(e) => setTeamName(e.target.value)}
            disabled={isTemplate}
            required
            autoComplete="off"
            className="h-10"
          />
          <Input
            id="workspace-prefix"
            value={prefix}
            onChange={(e) => setOwnPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))}
            required
            minLength={2}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!prefixProblem}
            aria-describedby="workspace-prefix-note"
            className="h-10"
          />
          <p id="workspace-prefix-note" className="col-span-2 text-xs text-muted-foreground">
            {prefixProblem ? (
              <span className="text-destructive">{prefixProblem}</span>
            ) : (
              `Your issues will be ${prefix || "KEY"}-1, ${prefix || "KEY"}-2 and so on. The key is fixed once there is an issue.`
            )}
          </p>
        </div>
        <RoleCards value={roles} onChange={setRoles} disabled={isTemplate} />
        <div className="flex items-start gap-2.5">
          <Checkbox id="use-template" checked={isTemplate} onCheckedChange={(checked) => setIsTemplate(checked === true)} className="mt-px" />
          <div className="grid gap-1.5">
            <Label htmlFor="use-template">Start with a team for each of them instead</Label>
            <p className="text-xs text-muted-foreground">{TEMPLATE.teams.map((t) => t.name).join(", ")}, each with its own states.</p>
          </div>
        </div>
        <Button type="submit" disabled={isSaving || !!prefixProblem || (!isTemplate && roles.length === 0)} className="mt-1 justify-self-start">
          {isSaving && <Loader2 className="animate-spin" />}
          Create workspace
        </Button>
      </form>
    </FrontDoor>
  );
}
