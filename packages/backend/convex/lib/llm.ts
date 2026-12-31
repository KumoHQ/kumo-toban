/**
 * The models the backend generates text with — all Claude, via the AI SDK
 * provider (the Convex Agent component needs an AI SDK model). Every
 * agent/generateText site imports from here, so a model change is one line.
 *
 *   agentModel   claude-sonnet-5-5 @ medium — workspace AI and the issue
 *                agent: multi-step tool use where latency still matters.
 *   writerModel  claude-opus-5-5 — client updates and other summaries: low
 *                volume, read by clients and teammates, so quality wins.
 *
 * Not here: RAG embeddings, which stay on gemini-embedding-001 (rag.ts) —
 * Anthropic has no embeddings model.
 */

import { createAnthropic, type AnthropicProviderOptions } from "@ai-sdk/anthropic";
import { defaultSettingsMiddleware, wrapLanguageModel } from "ai";

const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const withEffort = (model: string, effort: NonNullable<AnthropicProviderOptions["effort"]>) =>
  wrapLanguageModel({
    model: anthropic(model),
    middleware: defaultSettingsMiddleware({
      settings: { providerOptions: { anthropic: { effort } satisfies AnthropicProviderOptions } },
    }),
  });

export const agentModel = withEffort("claude-sonnet-5-5", "medium");
export const writerModel = anthropic("claude-opus-5-5");

// ─── Context hygiene ────────────────────────────────────────────────────────

import type { ModelMessage } from "ai";

type Part = { type?: string; providerOptions?: unknown; providerMetadata?: unknown } & Record<string, unknown>;

/**
 * Drop reasoning parts and provider metadata from history before it is sent
 * back to the model. A thread may hold another model's reasoning, which Claude
 * can't accept, and Claude's own thinking blocks are bound to the conversation
 * prefix — dropping every earlier one is the documented safe form (removing
 * only some can fail the request). The current turn's tool loop keeps its
 * thinking: the AI SDK carries it between steps, outside this handler. Text
 * and tool calls/results — the parts that carry meaning — are kept intact.
 */
export function stripReasoning(messages: ModelMessage[]): ModelMessage[] {
  const out: ModelMessage[] = [];
  for (const message of messages) {
    const { providerOptions: _po, ...rest } = message as ModelMessage & { providerOptions?: unknown };
    if (!Array.isArray(rest.content)) {
      out.push(rest as ModelMessage);
      continue;
    }
    const content = (rest.content as Part[])
      .filter((part) => part.type !== "reasoning" && part.type !== "redacted-reasoning")
      .map(({ providerOptions: _a, providerMetadata: _b, ...part }) => part);
    if (content.length === 0) continue; // a reasoning-only message has nothing to say
    out.push({ ...rest, content } as ModelMessage);
  }
  return out;
}

/** `contextHandler` for every Agent: history minus foreign reasoning. */
export const contextHandler = async (
  _ctx: unknown,
  args: { allMessages: ModelMessage[] },
): Promise<ModelMessage[]> => stripReasoning(args.allMessages);
