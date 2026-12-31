"use client";

import * as React from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { toast } from "sonner";
import {
  Play,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  SkipForward,
  ImageIcon,
  Video,
} from "lucide-react";

import { useWorkspace } from "@/components/workspace-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { SectionHeading } from "@/components/issues/section-heading";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";

const statusConfig = {
  pending: { label: "Pending", variant: "outline" as const, icon: Clock },
  running: { label: "Running", variant: "default" as const, icon: Loader2 },
  passed: {
    label: "Passed",
    variant: "secondary" as const,
    icon: CheckCircle2,
    className: "bg-[var(--lozenge-success-bg)] text-[var(--lozenge-success-text)]",
  },
  failed: { label: "Failed", variant: "destructive" as const, icon: XCircle },
  errored: { label: "Errored", variant: "destructive" as const, icon: XCircle },
  skipped: { label: "Skipped", variant: "secondary" as const, icon: SkipForward },
} as const;

function TestRunSteps({ testRunId }: { testRunId: string }) {
  const steps = useQuery(api.testRuns.getSteps, {
    testRunId: testRunId as Id<"testRuns">,
  });

  if (!steps) {
    return (
      <div className="p-2 text-xs text-muted-foreground">Loading steps...</div>
    );
  }

  return (
    <div className="border-t divide-y">
      {steps.map((step: any) => {
        const config =
          statusConfig[step.status as keyof typeof statusConfig] ||
          statusConfig.pending;
        const StatusIcon = config.icon;

        return (
          <div key={step._id} className="flex items-start gap-2 p-2 text-xs">
            <StatusIcon
              className={`size-3.5 shrink-0 mt-0.5 ${step.status === "running" ? "animate-spin" : ""} ${step.status === "passed" ? "text-[var(--success)]" : step.status === "failed" ? "text-[var(--destructive)]" : "text-muted-foreground"}`}
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs">{step.instruction}</p>
              {step.errorMessage && (
                <p className="text-xs text-[var(--destructive)] mt-0.5">
                  {step.errorMessage}
                </p>
              )}
              {step.durationMs && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {(step.durationMs / 1000).toFixed(1)}s
                </p>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {step.screenshotUrl && (
                <a
                  href={step.screenshotUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="View screenshot"
                >
                  <ImageIcon className="size-3.5 text-muted-foreground hover:text-foreground" />
                </a>
              )}
              {step.diffImageUrl && (
                <a
                  href={step.diffImageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="View visual diff"
                >
                  <ImageIcon className="size-3.5 text-[var(--chart-3)] hover:opacity-80" />
                </a>
              )}
              {step.visualDiff && (
                <span
                  className={`text-[10px] ${step.visualDiff.score > 5 ? "text-[var(--destructive)]" : "text-[var(--success)]"}`}
                >
                  {step.visualDiff.score.toFixed(1)}%
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function IssueTestRuns({ issueId }: { issueId: string }) {
  const { workspaceId } = useWorkspace();
  const testRuns = useQuery(api.testRuns.listByIssue, {
    issueId: issueId as Id<"issues">,
  });
  const environments = useQuery(api.environments.list, { workspaceId });
  const createTestRun = useMutation(api.testRuns.create);
  const checklists = useQuery(api.checklists.listByIssue, {
    issueId: issueId as Id<"issues">,
  });

  const [selectedEnvId, setSelectedEnvId] = React.useState<string>("");
  const [isTriggering, setIsTriggering] = React.useState(false);
  const [expandedRunId, setExpandedRunId] = React.useState<string | null>(null);

  // Auto-select first environment
  React.useEffect(() => {
    if (environments && environments.length > 0 && !selectedEnvId) {
      setSelectedEnvId(environments[0]._id);
    }
  }, [environments, selectedEnvId]);

  // Collect all checklist items as test steps
  const testSteps = React.useMemo(() => {
    if (!checklists) return [];
    return checklists.flatMap((cl: { items: { id: string; text: string }[] }) =>
      cl.items.map((item: { id: string; text: string }) => ({
        checklistItemId: item.id,
        instruction: item.text,
      })),
    );
  }, [checklists]);

  async function handleRunTests() {
    if (!selectedEnvId || testSteps.length === 0) return;

    setIsTriggering(true);
    try {
      await createTestRun({
        issueId: issueId as Id<"issues">,
        environmentId: selectedEnvId as Id<"environments">,
        steps: testSteps,
      });
      toast.success("Test run started");
    } catch {
      toast.error("Failed to start test run");
    } finally {
      setIsTriggering(false);
    }
  }

  if (!testRuns && !checklists) return null;
  if (testSteps.length === 0 && (!testRuns || testRuns.length === 0))
    return null;

  const hasEnvironments = environments && environments.length > 0;
  const isRunning = testRuns?.some(
    (r: { status: string }) => r.status === "running" || r.status === "pending",
  );

  return (
    <section>
      <SectionHeading title="Test runs" count={testRuns?.length || undefined}>
        {testSteps.length > 0 && (
          <div className="flex items-center gap-2">
            {hasEnvironments && (
              <Select value={selectedEnvId} onValueChange={(v) => setSelectedEnvId(v ?? "")}>
                <SelectTrigger className="h-7 text-xs w-[120px]">
                  <span className="truncate">
                    {environments?.find((e: { _id: string; name: string }) => e._id === selectedEnvId)?.name ||
                      "Select env"}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {environments?.map((env: { _id: string; name: string }) => (
                    <SelectItem key={env._id} value={env._id} label={env.name}>
                      {env.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={handleRunTests}
              disabled={!hasEnvironments || isTriggering || !!isRunning}
              title={
                !hasEnvironments
                  ? "Configure environments in workspace settings first"
                  : undefined
              }
            >
              {isTriggering || isRunning ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Play className="size-3" />
              )}
              {isTriggering
                ? "Starting..."
                : isRunning
                  ? "Running..."
                  : "Run tests"}
            </Button>
          </div>
        )}
      </SectionHeading>

      {/* Test run history */}
      {testRuns && testRuns.length > 0 && (
        <div className="flex flex-col gap-2">
          {testRuns.map((run: any) => {
            const config = statusConfig[run.status as keyof typeof statusConfig];
            const StatusIcon = config.icon;
            const isExpanded = expandedRunId === run._id;

            return (
              <div key={run._id} className="rounded-md border">
                <button
                  className="flex w-full flex-wrap items-center gap-2 p-2 text-left text-xs hover:bg-accent"
                  onClick={() =>
                    setExpandedRunId(isExpanded ? null : run._id)
                  }
                >
                  {isExpanded ? (
                    <ChevronDown className="size-3 shrink-0" />
                  ) : (
                    <ChevronRight className="size-3 shrink-0" />
                  )}
                  <Badge
                    variant={config.variant}
                    className={
                      ("className" in config ? config.className : "") +
                      " text-[10px] px-1.5 h-5"
                    }
                  >
                    <StatusIcon
                      className={`size-3 ${run.status === "running" ? "animate-spin" : ""}`}
                    />
                    {config.label}
                  </Badge>
                  <span className="text-muted-foreground">
                    {run.environmentName}
                  </span>
                  <span className="ml-auto text-muted-foreground">
                    {run.passedSteps}/{run.totalSteps} passed
                  </span>
                  {run.triggeredByUser && (
                    <span className="text-muted-foreground">
                      by {run.triggeredByUser.name}
                    </span>
                  )}
                </button>
                {isExpanded && (
                  <>
                    {run.recordingUrl && (
                      <div className="border-t p-2">
                        <a
                          href={run.recordingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                        >
                          <Video className="size-3.5" />
                          View recording
                        </a>
                      </div>
                    )}
                    <TestRunSteps testRunId={run._id} />
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
