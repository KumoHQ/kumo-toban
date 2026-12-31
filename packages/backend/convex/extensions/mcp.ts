import type { ActionCtx } from "../_generated/server";
import type { ApiAuth } from "../api/helpers";
import type { McpToolDefinition } from "../mcp/tools";

/** MCP tools this copy adds. */
export const EXTENSION_TOOLS: McpToolDefinition[] = [];

/** Runs one of EXTENSION_TOOLS. What it returns is the tool's answer, and what it throws is the error the caller sees. */
export async function runExtensionTool(
  _ctx: ActionCtx,
  _auth: ApiAuth,
  toolName: string,
  _args: Record<string, unknown>,
): Promise<unknown> {
  throw new Error(`Unknown tool: ${toolName}`);
}
