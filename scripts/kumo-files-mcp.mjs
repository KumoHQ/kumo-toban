#!/usr/bin/env node
// Kumo: local file MCP server (stdio), for Claude Desktop and Cursor.
//
// Kumo's own MCP server can't read files on your computer, and Claude can't
// type a file's bytes out as base64. This tiny server runs on your machine and
// gives Claude one tool, attach_files: it reads files by path and posts them
// on an issue as a comment.
//
//   KUMO_MCP_URL    (required) your server's MCP address, https://…/mcp
//   KUMO_MCP_KEY    (required) your Kumo API key, km_…
//   KUMO_WORKSPACE  default workspace slug or ID; without it, Claude names one
//
// No dependencies; needs Node 18+. Setup: docs/mcp-setup.md.

import { readFile, stat } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { homedir } from "node:os";
import { createInterface } from "node:readline";

const ENDPOINT = process.env.KUMO_MCP_URL;
const DEFAULT_WORKSPACE = process.env.KUMO_WORKSPACE;
const MAX_FILES = 8;
// The remote request is capped at ~20 MB and base64 adds a third.
const MAX_TOTAL_BYTES = 14 * 1024 * 1024;

const MIME = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".webp": "image/webp", ".heic": "image/heic", ".svg": "image/svg+xml",
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".m4v": "video/x-m4v",
  ".pdf": "application/pdf", ".txt": "text/plain", ".log": "text/plain", ".md": "text/markdown",
  ".csv": "text/csv", ".json": "application/json", ".zip": "application/zip",
};

const TOOL = {
  name: "attach_files",
  description:
    "Attach files from this computer to a Kumo issue — screenshots, screen recordings, logs, any file — posted as a comment. " +
    "Pass absolute paths or ~/ paths (e.g. ~/Desktop/bug.png). If the user dragged a file into chat, ask them where it is saved. " +
    `Up to ${MAX_FILES} files, ${MAX_TOTAL_BYTES / 1024 / 1024} MB in total; for bigger files use Kumo's create_upload_link tool.`,
  inputSchema: {
    type: "object",
    properties: {
      issue_id: { type: "string", description: "Issue identifier like 'KUMO-30' or its ID (required)" },
      paths: { type: "array", items: { type: "string" }, minItems: 1, maxItems: MAX_FILES, description: "File paths to attach (required)" },
      comment: { type: "string", description: "Comment text posted with the files (optional, markdown ok)" },
      workspace: { type: "string", description: DEFAULT_WORKSPACE ? `Workspace slug or ID. Defaults to ${DEFAULT_WORKSPACE}.` : "Workspace slug or ID (required)" },
    },
    required: ["issue_id", "paths"],
  },
};

const text = (t, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });

async function attachFiles({ issue_id, paths, comment, workspace }) {
  for (const name of ["KUMO_MCP_URL", "KUMO_MCP_KEY"]) {
    if (!process.env[name]) return text(`${name} is not set for the kumo-files server. Add it to the server's env in your MCP config.`, true);
  }
  if (!workspace && !DEFAULT_WORKSPACE) return text("Give the workspace, or set KUMO_WORKSPACE in the server's env.", true);
  if (!issue_id || !Array.isArray(paths) || paths.length === 0) return text("Give issue_id and at least one path.", true);
  if (paths.length > MAX_FILES) return text(`At most ${MAX_FILES} files per comment.`, true);

  const media = [];
  let total = 0;
  for (const p of paths) {
    const full = resolve(p.replace(/^~(?=$|\/)/, homedir()));
    let info;
    try {
      info = await stat(full);
    } catch {
      return text(`No file at ${full}.`, true);
    }
    if (!info.isFile()) return text(`${full} is not a file.`, true);
    if (info.size === 0) return text(`${full} is empty.`, true);
    total += info.size;
    if (total > MAX_TOTAL_BYTES) {
      return text(`These files are over ${MAX_TOTAL_BYTES / 1024 / 1024} MB together. Attach fewer at a time, or use create_upload_link.`, true);
    }
    const data = await readFile(full);
    media.push({
      name: basename(full),
      mime_type: MIME[extname(full).toLowerCase()] || "application/octet-stream",
      data_base64: data.toString("base64"),
    });
  }

  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.KUMO_MCP_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "add_comment",
          arguments: { workspace_id: workspace || DEFAULT_WORKSPACE, issue_id, body: comment || "", media },
        },
      }),
    });
  } catch (err) {
    return text(`Couldn't reach Kumo (${ENDPOINT}): ${err.message}`, true);
  }
  const raw = await res.text();
  if (!res.ok) return text(`Kumo answered HTTP ${res.status}: ${raw.slice(0, 300)}`, true);
  // Plain JSON, or the last `data:` line of an event stream.
  const json = raw.trimStart().startsWith("{") ? raw : raw.split("\n").filter((l) => l.startsWith("data:")).pop()?.slice(5);
  try {
    const reply = JSON.parse(json);
    if (reply.error) return text(`Kumo error: ${reply.error.message}`, true);
    const out = reply.result?.content?.[0]?.text ?? "";
    return reply.result?.isError ? text(out, true) : text(`Attached ${media.length} file(s) to ${issue_id}.\n${out}`);
  } catch {
    return text(`Unexpected reply from Kumo: ${raw.slice(0, 300)}`, true);
  }
}

async function handle(msg) {
  switch (msg.method) {
    case "initialize":
      return {
        protocolVersion: msg.params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "kumo-files", version: "1.0.0" },
      };
    case "ping":
      return {};
    case "tools/list":
      return { tools: [TOOL] };
    case "tools/call":
      if (msg.params?.name !== TOOL.name) throw Object.assign(new Error(`Unknown tool ${msg.params?.name}`), { code: -32602 });
      return await attachFiles(msg.params.arguments ?? {});
    default:
      throw Object.assign(new Error(`Method not found: ${msg.method}`), { code: -32601 });
  }
}

const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");

createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  if (msg.id === undefined || msg.id === null) return; // notifications need no reply
  try {
    send({ jsonrpc: "2.0", id: msg.id, result: await handle(msg) });
  } catch (err) {
    send({ jsonrpc: "2.0", id: msg.id, error: { code: err.code ?? -32603, message: err.message } });
  }
});
