import { isLoopback } from "./ai-agents";

/**
 * The Toban MCP endpoint is stateless. Check a read against this workspace,
 * not just an HTTP 200 (including JSON-RPC errors) or a key's last-used time.
 * Never include a server error body or the credential in the UI.
 */
export async function testAgentConnection(
  endpoint: string,
  key: string,
  workspaceId: string,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  const url = new URL(endpoint);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback(url))) {
    return "Use HTTPS or a local server to test a key.";
  }
  if (!key.startsWith("km_")) return "Enter a Toban API key starting with km_.";

  let response: Response;
  try {
    response = await request(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "list_workspaces", arguments: {} },
      }),
    });
  } catch {
    return "Couldn’t reach the MCP server. Check your network and the server address.";
  }

  const rejected = "Check that the key is complete, still active and has access to this workspace.";
  if (response.status === 401 || response.status === 403) return rejected;
  if (!response.ok) return `The MCP server returned HTTP ${response.status}. Check the server and retry.`;

  const invalid = "Unexpected response. Check that the address points to Toban’s MCP server.";
  try {
    const { jsonrpc, id, error, result } = await response.json();
    if (error || result?.isError) return rejected;
    if (jsonrpc !== "2.0" || id !== 1 || result?.content?.[0]?.type !== "text") return invalid;
    const workspaces: unknown = JSON.parse(result.content[0].text);
    if (!Array.isArray(workspaces)) return invalid;
    if (!workspaces.some((workspace) => workspace?._id === workspaceId)) {
      return "This key can’t see this workspace. Use a key made for this workspace.";
    }
    return null;
  } catch {
    return invalid;
  }
}
