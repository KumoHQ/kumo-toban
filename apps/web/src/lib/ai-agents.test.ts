import { test } from "bun:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { SKILLS, agentConfig, agentScopes, connectorGuidance, installCommand, mcpEndpoint, standupPrompt } from "./ai-agents";
import { testAgentConnection } from "./test-agent-connection";

test("developer keys add only issue writes to the read-only preset", () => {
  const read = ["issues:read", "teams:read", "projects:read", "labels:read", "members:read"];
  assert.deepEqual(agentScopes("read"), read);
  assert.deepEqual(agentScopes("developer"), [...read, "issues:write"]);
});

const endpoint = "https://board.example.org/mcp";
test("Docker uses the public origin and each client references its own environment variable syntax", () => {
  assert.equal(mcpEndpoint("http://backend:3211", true, "https://board.example.org"), endpoint);
  assert.equal(mcpEndpoint("http://backend:3211", true), null);
  assert.equal(mcpEndpoint("https://example.convex.site/", false, "https://board.example.org"), "https://example.convex.site/mcp");
  assert.equal(agentConfig("other", endpoint).snippet, endpoint);
  assert.equal(agentConfig("codex", endpoint).snippet, `codex mcp add toban --url ${endpoint} --bearer-token-env-var TOBAN_API_KEY`);
  const server = (agent: "cursor" | "claude-code") => JSON.parse(agentConfig(agent, endpoint).snippet).mcpServers.toban;
  assert.deepEqual(server("cursor"), { url: endpoint, headers: { Authorization: "Bearer ${env:TOBAN_API_KEY}" } });
  assert.deepEqual(server("claude-code"), { type: "http", url: endpoint, headers: { Authorization: "Bearer ${TOBAN_API_KEY}" } });
});

test("hosted connectors need a public HTTPS server and local Docker works on the same computer", () => {
  for (const host of ["localhost", "board.localhost", "127.0.0.1", "[::1]"]) {
    assert.match(connectorGuidance(`http://${host}:3000/mcp`), /this computer.*publicly reachable HTTPS/);
  }
  assert.match(connectorGuidance("http://board.example.org/mcp"), /Set up HTTPS/);
  assert.doesNotMatch(connectorGuidance(endpoint), /this computer/);
});

test("the installer and catalog cover the published skills", () => {
  // Keep the catalog in step with the folders the installer will actually discover.
  const folders = readdirSync(join(import.meta.dirname, "../../../../skills")).filter((name) => name.startsWith("toban-"));
  assert.deepEqual(SKILLS.map(([name]) => name).sort(), folders.sort());
  assert.equal(installCommand("other"), 'npx skills@1.13.1 add KumoHQ/kumo-toban --skill "toban-*"');
  for (const agent of ["codex", "claude-code", "cursor"] as const) {
    assert.equal(installCommand(agent), `${installCommand("other")} -a ${agent}`);
  }
});

test("standups distinguish projects and workspaces with identical names", () => {
  const board = { _id: "ws1", name: "Board" };
  const reports = { _id: "p1", name: "Reports" };
  const prompt = standupPrompt(board, reports);
  assert.match(prompt, /"Reports".*project_id p1.*"Board".*workspace_id ws1/);
  assert.notEqual(prompt, standupPrompt(board, { ...reports, _id: "p2" }));
  assert.notEqual(prompt, standupPrompt({ ...board, _id: "ws2" }, reports));
  assert.match(standupPrompt(board), /for workspace "Board".*workspace_id ws1/);
  assert.doesNotMatch(standupPrompt(board), /project_id/);
});

function check(body: unknown, status = 200) {
  return testAgentConnection(endpoint, "km_fixture", "ws", async (url, init) => {
    assert.equal(url, endpoint);
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer km_fixture");
    assert.deepEqual(JSON.parse(String(init.body)).params, { name: "list_workspaces", arguments: {} });
    return Response.json(body, { status });
  });
}
const reply = (value: unknown) => ({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify(value) }] } });
test("the connection must return this workspace ID", async () => {
  assert.equal(await check(reply([{ _id: "other" }, { _id: "ws" }])), null);
  assert.match((await check(reply([{ _id: "other", name: "ws" }])))!, /can’t see/);
});

test("fail closed on authentication, JSON-RPC, tool and malformed responses", async () => {
  assert.match((await check({ error: { message: "secret" } }))!, /key is complete/);
  assert.match((await check({ result: { isError: true } }))!, /key is complete/);
  assert.match((await check({}, 401))!, /key is complete/);
  assert.match((await check({}, 502))!, /502/);
  assert.match((await check(reply(null)))!, /Unexpected/);
  assert.match((await check({}))!, /Unexpected/);
});

test("reject insecure remote connections and distinguish network failures", async () => {
  const offline = async () => { throw new Error("No route"); };
  assert.match((await testAgentConnection(endpoint, "km_fixture", "ws", offline))!, /Couldn’t reach/);
  assert.match((await testAgentConnection("http://board.example.org/mcp", "km_fixture", "ws", offline))!, /HTTPS/);
});
