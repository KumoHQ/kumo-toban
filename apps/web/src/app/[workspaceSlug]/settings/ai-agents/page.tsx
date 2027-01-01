"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { env } from "@kumo-toban/env/web";
import { useQuery } from "convex/react";
import { ArrowUpRight, Check, ChevronRight, Copy, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { AGENTS, SKILLS, agentConfig, connectorGuidance, installCommand, mcpEndpoint, standupPrompt } from "@/lib/ai-agents";
import { AgentKeyDialog } from "./agent-key-dialog";

const linkStyle = "text-[var(--link)] underline underline-offset-4 hover:decoration-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
const docs = "https://github.com/KumoHQ/kumo-toban/blob/main/docs";

function CopyButton({ label, text }: { label: string; text: string }) {
  const [copies, setCopies] = React.useState(0);
  const copied = copies > 0;
  React.useEffect(() => {
    if (!copies) return;
    const timer = setTimeout(() => setCopies(0), 1800);
    return () => clearTimeout(timer);
  }, [copies]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopies((count) => count + 1);
    } catch {
      setCopies(0);
      toast.error("Couldn’t copy. Select the text and copy it manually.");
    }
  }

  return (
    <Button variant="ghost" size="icon" title={label} aria-label={label} onClick={copy}>
      {copied ? <Check className="text-[var(--success)]" /> : <Copy />}
      <span role="status" className="sr-only">{copied && "Copied"}</span>
    </Button>
  );
}

function Snippet({ label, text, prose }: { label: string; text: string; prose?: boolean }) {
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-md bg-muted py-1 pr-1 pl-3">
      <div className="min-w-0 flex-1 self-center py-1.5 whitespace-pre-wrap text-foreground select-text [overflow-wrap:anywhere]">
        {prose ? text : <code className="text-xs">{text}</code>}
      </div>
      <CopyButton key={text} label={label} text={text} />
    </div>
  );
}

function Step({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="py-4 pl-1 marker:tabular-nums">
      <div className="grid grid-cols-1 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-foreground">{title}</h2>
          {action}
        </div>
        {children}
      </div>
    </li>
  );
}

// Preserve the other selection and any issue open beside settings.
function choose(param: "agent" | "project", value: string) {
  const url = new URL(window.location.href);
  url.searchParams.set(param, value);
  window.history.replaceState(null, "", url);
}

function Standup() {
  const { workspaceId, workspace } = useWorkspace();
  const projects = useQuery(api.projects.list, { workspaceId });
  const selection = useSearchParams().get("project");
  const project = selection
    ? projects?.find((p) => p._id === selection)
    : projects?.find((p) => p.status === "in_progress") ?? projects?.find((p) => p.status === "planned") ?? projects?.[0];
  const missing = selection && selection !== "workspace" && !project;
  const names = new Map<string, number>();
  for (const p of projects ?? []) names.set(p.name, (names.get(p.name) ?? 0) + 1);
  const label = (p: { name: string; _id: string }) =>
    (names.get(p.name) ?? 0) > 1 ? `${p.name} · ${p._id.slice(-6)}` : p.name;

  return (
    <Step
      title="Try a read-only standup"
      action={projects && (projects.length > 0 || missing) && (
        <Select
          value={missing ? null : project?._id ?? "workspace"}
          onValueChange={(id) => { if (id) choose("project", id); }}
        >
          <SelectTrigger size="sm" aria-label="Standup project" className="max-w-full text-[13px] text-foreground @sm:max-w-64">
            <SelectValue><span className="truncate">{missing ? "Choose project" : project ? label(project) : "Whole workspace"}</span></SelectValue>
          </SelectTrigger>
          <SelectContent align="end" className="w-64 max-w-[calc(100vw-2rem)] [&_[data-slot=select-item]>span]:min-w-0">
            <SelectItem value="workspace">Whole workspace</SelectItem>
            {projects.map((p) => <SelectItem key={p._id} value={p._id}><span className="truncate" title={p._id}>{label(p)}</span></SelectItem>)}
          </SelectContent>
        </Select>
      )}
    >
      {!projects ? <Skeleton className="h-14" /> : missing ? (
        <p>This project is unavailable. Choose another project or the whole workspace.</p>
      ) : (
        <>
          <p>Restart your agent after installation and send it this prompt.</p>
          <Snippet prose label="Copy standup prompt" text={standupPrompt(workspace, project)} />
        </>
      )}
    </Step>
  );
}

function Skills() {
  return (
    <section id="skills" className="scroll-mt-16">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Skills</h2>
        <a className={`${linkStyle} inline-flex items-center gap-1 text-[13px]`} href={`${docs}/agent-skills.md`} target="_blank" rel="noreferrer">
          Skills guide <ArrowUpRight className="size-3.5" />
        </a>
      </div>
      <ul className="divide-y border-y">
        {SKILLS.map(([skill, prompt]) => (
          <li key={skill} className="flex min-h-12 items-center gap-3 py-2">
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-1 text-[13px] @lg:grid-cols-[9rem_1fr] @lg:items-baseline">
              <code className="text-xs font-medium">{skill}</code>
              <span className="text-muted-foreground">{prompt}</span>
            </div>
            <CopyButton label={`Copy ${skill} prompt`} text={`Use ${skill}. ${prompt}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AgentSettingsPage() {
  const { workspaceId, role, slug, workspace } = useWorkspace();
  const admin = role === "owner" || role === "admin";
  const selected = useSearchParams().get("agent");
  const agent = AGENTS.find((a) => a.value === selected) ?? AGENTS[0];
  const client = agent.value === "other" ? "MCP client" : agent.label;
  const [dialog, setDialog] = React.useState<"create" | "test" | null>(null);
  const [origin, setOrigin] = React.useState<string>();
  React.useEffect(() => setOrigin(window.location.origin), []);
  const endpoint = mcpEndpoint(env.NEXT_PUBLIC_CONVEX_SITE_URL, !!env.NEXT_PUBLIC_CONVEX_SAME_ORIGIN, origin);
  if (!endpoint) return <Skeleton className="h-36 w-full" />;
  const config = agentConfig(agent.value, endpoint);

  return (
    <div className="grid grid-cols-1 gap-6 [overflow-wrap:anywhere]">
      <SettingsHeading title="AI agents" description={`Connect your coding agent to ${workspace.name} over MCP.`}>
        {admin && (
          <Button onClick={() => setDialog("create")}>
            <Plus /> New API key
          </Button>
        )}
      </SettingsHeading>
      <div>
        <Segmented
          label="Coding agent"
          options={AGENTS}
          value={agent.value}
          onChange={(value) => choose("agent", value)}
          className="mb-4 h-auto max-w-full flex-wrap @max-sm:grid @max-sm:w-full @max-sm:grid-cols-2 @max-sm:[&>button]:h-9 @max-sm:[&>button]:justify-center"
        />
        <ol className="list-decimal divide-y border-y pl-5 text-[13px] leading-5 text-muted-foreground">
          <Step title="Set your API key" action={admin && (
            <Button size="sm" variant="outline" onClick={() => setDialog("test")}>Test connection</Button>
          )}>
            <p>
              {admin ? (
                <>Create a read-only key to start, or use an existing <Link className={linkStyle} href={`/${slug}/settings/api-keys`}>workspace key</Link>. </>
              ) : (
                <>Only workspace admins can create keys. Ask an admin about access for your agent. </>
              )}
              {agent.value !== "other" && <>Set <code className="text-xs text-foreground">TOBAN_API_KEY</code> in the environment where you launch {client}. </>}
              Keep the key out of your repository and chat.
            </p>
          </Step>
          <Step title={`Connect ${agent.value === "other" ? "your MCP client" : client}`}>
            <p>{config.instruction}</p>
            <Snippet label={agent.value === "other" ? "Copy server address" : "Copy MCP configuration"} text={config.snippet} />
            {agent.value === "other" && (
              <>
                <p>{connectorGuidance(endpoint)}</p>
                <p>Clients that only ask for a URL use OAuth. Signing in gives the client your permissions in every workspace where you’re a member. Review or revoke access in <Link className={linkStyle} href={`/${slug}/settings/apps`}>Connected apps</Link>.</p>
              </>
            )}
          </Step>
          <Step title={`Install ${SKILLS.length} Toban skills`}>
            <p>Run this in the repository you manage with Toban. <a className={linkStyle} href="#skills">Browse skills</a></p>
            <Snippet label="Copy install command" text={installCommand(agent.value)} />
          </Step>
          <Standup />
        </ol>
        <details className="group mt-3 text-[13px]">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 group-open:rotate-90" /> Trouble connecting?
          </summary>
          <div className="mt-2 grid gap-2 pl-5 text-muted-foreground">
            <p>Ask your agent to call <code>list_workspaces</code>. If the tool is missing, check the MCP address and restart your client. If the workspace is missing, check the key’s scope and the owner’s access. OAuth and account keys require workspace membership.</p>
            <p>For a missing skill, reopen the project where you installed it and start a new session. <a className={linkStyle} href={`${docs}/mcp-setup.md`} target="_blank" rel="noreferrer">MCP setup guide</a></p>
          </div>
        </details>
      </div>
      <Skills />
      {admin && dialog && (
        <AgentKeyDialog key={workspaceId} mode={dialog} client={client} endpoint={endpoint} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
