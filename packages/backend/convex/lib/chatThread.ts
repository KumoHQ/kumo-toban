/**
 * `issues.agentThreadId` holds one of two things: the issue's AI chat, or the
 * claim token of an automation working on the issue ("agent:…", set over
 * MCP). Only the chat itself may store a chat's id: whoever can see the issue
 * can read the chat it names. No server imports, so the web can use it too.
 */
export const isClaimToken = (agentThreadId: string | undefined): boolean => agentThreadId?.includes(":") ?? false;
