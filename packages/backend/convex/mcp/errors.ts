/**
 * The message an MCP caller sees for a failed tool call. An error thrown in a
 * query or mutation reaches the executor wrapped by Convex ("[Request ID: …]
 * Server Error", "Uncaught Error: …", then a stack trace); the caller needs
 * only what went wrong.
 */
export function toolErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : err === undefined ? "" : String(err);
  const message = raw
    .replace(/^\[Request ID: [^\]]*\] Server Error\s*/, "")
    .replace(/^Uncaught (?:Convex)?Error: /, "")
    .replace(/\n\s+at [\s\S]*$/, "")
    .trim();
  return message || "Tool execution failed";
}
