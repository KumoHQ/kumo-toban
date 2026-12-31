import Anthropic from "@anthropic-ai/sdk";

/**
 * Claude Sonnet 5.5 decides each browser step of an AI UI test run: one
 * action at a time from the page's accessibility tree, latency per step
 * matters, and medium effort keeps the decision careful without stalling.
 * ANTHROPIC_API_KEY comes from the Trigger.dev environment.
 */
const MODEL = "claude-sonnet-5-5";
const client = new Anthropic();

async function generateText(prompt: string): Promise<string> {
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "medium" },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") throw new Error(`${MODEL} declined this test step`);
  return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
}

export interface PlaywrightAction {
  type: "goto" | "click" | "fill" | "wait" | "assert" | "screenshot" | "scroll" | "hover" | "select" | "press";
  selector?: string;
  value?: string;
  url?: string;
  text?: string;
  key?: string;
  timeout?: number;
}

// --- Agentic types ---

export interface AgentActionResponse {
  type: "action";
  action: PlaywrightAction;
  reasoning: string;
}

export interface AgentDoneResponse {
  type: "done";
  assertion: {
    type: "visible" | "text_contains" | "url_contains" | "element_exists";
    value: string;
    selector?: string;
  };
  reasoning: string;
}

export type AgentStepResponse = AgentActionResponse | AgentDoneResponse;

/**
 * Agentic step-by-step browser control.
 * Given the current page state, returns either a single action to execute
 * or a "done" signal with a final assertion to verify.
 */
export async function agentStep(
  instruction: string,
  pageUrl: string,
  pageSnapshot: string,
  environmentVariables: { key: string; value: string }[],
  actionHistory: { action: string; result: string }[],
): Promise<AgentStepResponse> {
  const envVarText = environmentVariables
    .map((v) => `${v.key}=${v.value}`)
    .join("\n");

  const historyText = actionHistory.length > 0
    ? actionHistory
        .map((h, i) => `  ${i + 1}. ${h.action} → ${h.result}`)
        .join("\n")
    : "  (none yet)";

  const text = await generateText(`You are a QA test automation agent controlling a real browser via Playwright.
Your job is to complete this test instruction: "${instruction}"

You work ONE ACTION AT A TIME. After each action, you'll see a fresh snapshot of the page so you can decide what to do next based on the ACTUAL page state.

## Current State
- Page URL: ${pageUrl}
- Environment variables:
${envVarText || "  (none)"}

## Actions Already Taken
${historyText}

## Current Page Structure (accessibility tree)
${pageSnapshot}

## Your Response
Return a JSON object — either an ACTION to perform, or DONE if the instruction is complete.

### To perform an action:
{
  "type": "action",
  "action": {
    "type": "goto|click|fill|press|scroll|hover|select|wait",
    "selector": "...",
    "value": "...",
    "url": "...",
    "key": "..."
  },
  "reasoning": "Why this action"
}

### When the instruction is complete:
{
  "type": "done",
  "assertion": {
    "type": "text_contains|url_contains|visible|element_exists",
    "value": "text to verify or URL fragment"
  },
  "reasoning": "Why the instruction is complete"
}

## Rules for selectors
- READ the accessibility tree carefully. Use selectors that match what you actually see.
- Prefer: role-based (\`role=button[name="Submit"]\`), text-based (\`text=Sign in\`), label-based (\`[aria-label="Search"]\`), placeholder (\`[placeholder="Email"]\`)
- For inputs: use \`[placeholder="..."]\` or \`label:has-text("...") >> input\` or \`role=textbox[name="..."]\`
- For buttons: use \`role=button[name="..."]\` or \`text=...\`
- For links: use \`role=link[name="..."]\` or \`text=...\`
- Avoid guessing CSS class names or IDs — they change across sites.
- If the page has a search box, look for an input with a relevant placeholder or role in the snapshot.

## Rules for assertions
- Prefer "text_contains" without a selector (omit "selector" field) to check the full page body.
- Use "url_contains" when verifying navigation (e.g., after a search or clicking a link).
- Only include a "selector" if you can see the exact element in the CURRENT snapshot.

## Rules for actions
- Only return ONE action at a time.
- After filling an input, you usually need a separate action to submit (press Enter or click a button).
- Use environment variables when they match the instruction context.
- If you've already completed all necessary actions and can see the expected result in the current snapshot, return "done".
- Don't repeat actions that already succeeded (check action history).

Return ONLY the JSON object, no markdown fences or explanation outside the JSON.`);

  const cleaned = text.replace(/```json?\n?/g, "").replace(/```/g, "").trim();
  return JSON.parse(cleaned) as AgentStepResponse;
}
