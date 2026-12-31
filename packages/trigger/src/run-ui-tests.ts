import { task } from "@trigger.dev/sdk/v3";
import { launchBrowser, executeAction, runAssertion, getPageSnapshot, takeScreenshot } from "./lib/browser";
import { agentStep } from "./lib/ai";
import type { AgentStepResponse } from "./lib/ai";
import { TestReporter } from "./lib/reporter";
import { compareImages, findMatchingReference } from "./lib/visual-diff";
import * as fs from "fs";

export interface TestRunPayload {
  testRunId: string;
  workspaceId: string;
  callbackBaseUrl: string;
  callbackApiKey: string;
  environmentUrl: string;
  environmentVariables: { key: string; value: string }[];
  steps: {
    stepIndex: number;
    instruction: string;
    checklistItemId?: string;
  }[];
  referenceImages: {
    name: string;
    url: string;
  }[];
}

const RUN_TIMEOUT = 14 * 60 * 1000; // 14 minutes (leave 1 min buffer before maxDuration)

export const runUITests = task({
  id: "run-ui-tests",
  machine: { preset: "medium-2x" },
  maxDuration: 900, // 15 minutes
  retry: { maxAttempts: 1 }, // Don't retry — each run modifies browser state
  onFailure: async ({ payload, error }) => {
    // Report failure back to Convex so the run doesn't stay stuck as "running"
    // Note: this does NOT fire for timeouts or crashes, only code errors
    try {
      const p = payload as TestRunPayload;
      const reporter = new TestReporter(
        p.callbackBaseUrl,
        p.callbackApiKey,
        p.workspaceId,
        p.testRunId,
      );
      await reporter.updateRun({
        status: "errored",
        completedAt: Date.now(),
        summary: `Run errored: ${error instanceof Error ? error.message : "Unknown error"}`,
      });
    } catch {
      // Best effort — if callback also fails, nothing we can do
    }
  },
  run: async (payload: TestRunPayload) => {
    const reporter = new TestReporter(
      payload.callbackBaseUrl,
      payload.callbackApiKey,
      payload.workspaceId,
      payload.testRunId,
    );

    // Mark run as started
    await reporter.updateRun({
      status: "running",
      startedAt: Date.now(),
    });

    const { browser, context, page } = await launchBrowser();

    let passedSteps = 0;
    let failedSteps = 0;
    const startTime = Date.now();
    let runError: unknown = null;

    try {
      // Navigate to base URL first
      await page.goto(payload.environmentUrl, { waitUntil: "domcontentloaded" });

      for (const step of payload.steps) {
        // Check timeout
        if (Date.now() - startTime > RUN_TIMEOUT) {
          await reporter.reportStep({
            stepIndex: step.stepIndex,
            status: "skipped",
            errorMessage: "Run timeout exceeded (14 minutes)",
          });
          continue;
        }

        // Mark step as running
        await reporter.reportStep({
          stepIndex: step.stepIndex,
          status: "running",
        });

        const stepStart = Date.now();

        try {
          // Agentic loop: execute one action at a time with fresh page state
          const MAX_AGENT_TURNS = 15;
          const actions: { description: string; timestamp: number }[] = [];
          const actionHistory: { action: string; result: string }[] = [];
          let result: { passed: boolean; error?: string } = { passed: false, error: "Agent did not complete within max turns" };

          for (let turn = 0; turn < MAX_AGENT_TURNS; turn++) {
            // Get fresh page snapshot for each turn
            const snapshot = await getPageSnapshot(page);

            // Ask the LLM for the next action (or done)
            let response: AgentStepResponse;
            try {
              response = await agentStep(
                step.instruction,
                page.url(),
                snapshot,
                payload.environmentVariables,
                actionHistory,
              );
            } catch (aiError) {
              // LLM call failed — mark as error and break
              result = { passed: false, error: `AI interpretation failed: ${aiError instanceof Error ? aiError.message : String(aiError)}` };
              break;
            }

            if (response.type === "done") {
              // LLM says instruction is complete — run the final assertion
              result = await runAssertion(page, response.assertion);
              break;
            }

            // Execute the single action
            try {
              const description = await executeAction(page, response.action);
              actions.push({ description, timestamp: Date.now() });
              actionHistory.push({ action: description, result: "success" });
            } catch (actionError) {
              const errorMsg = actionError instanceof Error ? actionError.message : String(actionError);
              actionHistory.push({
                action: `${response.action.type} ${response.action.selector || response.action.url || ""}`.trim(),
                result: `failed: ${errorMsg}`,
              });
              // Don't break — let the LLM see the failure and try an alternative
            }

            // Brief wait for page to settle after action
            await page.waitForLoadState("domcontentloaded").catch(() => {});
            await page.waitForTimeout(500);
          }

          // Take screenshot
          const screenshotBuffer = await takeScreenshot(page);
          const screenshotStorageId = await reporter.uploadFile(
            screenshotBuffer,
            "image/png",
          );

          // Visual regression check
          let visualDiff: {
            score: number;
            diffImageStorageId: string;
            referenceImageStorageId: string;
          } | undefined;
          const matchingRef = findMatchingReference(
            step.instruction,
            payload.referenceImages,
          );
          if (matchingRef) {
            try {
              const refResponse = await globalThis.fetch(matchingRef.url);
              const refBuffer = Buffer.from(await refResponse.arrayBuffer());
              const diffResult = await compareImages(screenshotBuffer, refBuffer);
              const diffStorageId = await reporter.uploadFile(
                diffResult.diffBuffer,
                "image/png",
              );
              const refStorageId = await reporter.uploadFile(
                refBuffer,
                "image/png",
              );

              visualDiff = {
                score: Math.round(diffResult.mismatchPercentage * 10) / 10,
                diffImageStorageId: diffStorageId,
                referenceImageStorageId: refStorageId,
              };

              // Fail if mismatch exceeds threshold (5%)
              if (diffResult.mismatchPercentage > 5 && result.passed) {
                result.passed = false;
                result.error = `Visual mismatch: ${diffResult.mismatchPercentage.toFixed(1)}% differs from reference "${matchingRef.name}"`;
              }
            } catch (err) {
              console.warn("Visual comparison failed:", err);
            }
          }

          if (result.passed) {
            passedSteps++;
            await reporter.reportStep({
              stepIndex: step.stepIndex,
              status: "passed",
              actions,
              screenshotStorageId,
              durationMs: Date.now() - stepStart,
              visualDiff,
            });
          } else {
            failedSteps++;
            await reporter.reportStep({
              stepIndex: step.stepIndex,
              status: "failed",
              actions,
              errorMessage: result.error,
              screenshotStorageId,
              durationMs: Date.now() - stepStart,
              visualDiff,
            });
          }
        } catch (error) {
          failedSteps++;

          // Try to take a screenshot of the error state
          let screenshotStorageId: string | undefined;
          try {
            const buf = await takeScreenshot(page);
            screenshotStorageId = await reporter.uploadFile(buf, "image/png");
          } catch {
            // Ignore screenshot errors
          }

          await reporter.reportStep({
            stepIndex: step.stepIndex,
            status: "failed",
            errorMessage: error instanceof Error ? error.message : String(error),
            screenshotStorageId,
            durationMs: Date.now() - stepStart,
          });
        }
      }

      runError = null;
    } catch (error) {
      runError = error;
    }

    // Always try to upload recording, even on error
    let recordingStorageId: string | undefined;
    try {
      await context.close(); // Finalize video
      const videoPath = await page.video()?.path();
      if (videoPath && fs.existsSync(videoPath)) {
        const videoBuffer = fs.readFileSync(videoPath);
        recordingStorageId = await reporter.uploadFile(videoBuffer, "video/webm");
      }
    } catch {
      // Video upload is best-effort
    }

    try {
      await browser.close();
    } catch {
      // Ignore browser close errors
    }

    if (runError) {
      // Report error with recording if available
      await reporter.updateRun({
        status: "errored",
        completedAt: Date.now(),
        passedSteps,
        failedSteps,
        recordingStorageId,
        summary: `Run errored: ${runError instanceof Error ? runError.message : String(runError)}`,
      });
      throw runError;
    }

    // Final status
    const overallStatus = failedSteps === 0 ? "passed" : "failed";
    await reporter.updateRun({
      status: overallStatus,
      completedAt: Date.now(),
      passedSteps,
      failedSteps,
      recordingStorageId,
      summary: `${passedSteps}/${payload.steps.length} steps passed${failedSteps > 0 ? `, ${failedSteps} failed` : ""}`,
    });

    return { status: overallStatus, passedSteps, failedSteps };
  },
});
