import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { forwardJsonRpc } from "../bin/hopbase-mcp.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BIN = join(__dirname, "../bin/hopbase-mcp.mjs");

test("wraps gateway HTTP 401 non-JSON-RPC payload into valid JSON-RPC error", async () => {
  const fakeFetch = async () => ({
    status: 401,
    text: async () =>
      JSON.stringify({
        error: {
          code: "missing_api_key",
          message: "Missing Authorization header; set HOPBASE_API_KEY.",
          type: "authentication_error",
        },
      }),
  });

  const raw = await forwardJsonRpc(
    JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "get_balance" } }),
    { fetchImpl: fakeFetch }
  );
  const parsed = JSON.parse(raw);
  assert.equal(parsed.jsonrpc, "2.0");
  assert.equal(parsed.id, 7);
  assert.equal(parsed.error.code, -32001);
  assert.equal(parsed.error.data.code, "missing_api_key");
});

test("suppresses stdout output for JSON-RPC notifications (HTTP 202)", async () => {
  const fakeFetch = async () => ({ status: 202, text: async () => "" });
  const out = await forwardJsonRpc(
    JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    { fetchImpl: fakeFetch }
  );
  assert.equal(out, null);
});

test("end-to-end stdio handshake and tools/list against live https://api.hop-base.com/mcp", async () => {
  const child = spawn(process.execPath, [BIN], {
    env: { ...process.env, HOPBASE_API_KEY: "" },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const lines = [];
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      lines.push(buf.slice(0, idx));
      buf = buf.slice(idx + 1);
    }
  });

  child.stdin.write(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "hopbase-mcp-test", version: "1.1.0" },
      },
    }) + "\n"
  );
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }) + "\n");
  child.stdin.end();

  await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
  });

  assert.equal(lines.length, 2);
  const initResp = JSON.parse(lines[0]);
  const listResp = JSON.parse(lines[1]);
  assert.equal(initResp.id, 1);
  assert.equal(initResp.result.serverInfo.name, "hopbase-gateway");
  assert.equal(listResp.id, 2);
  const toolNames = listResp.result.tools.map((t) => t.name);
  for (const expected of [
    "get_balance",
    "get_key_info",
    "list_models",
    "get_usage",
    "search_docs",
    "get_model_limits",
  ]) {
    assert.ok(toolNames.includes(expected), `missing tool ${expected}`);
  }
});

test("CLI entry point runs via npm-style bin symlink named hopbase-mcp", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hopbase-mcp-bin-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const linkPath = join(dir, "hopbase-mcp");
  symlinkSync(BIN, linkPath);

  assert.equal(execFileSync(linkPath, ["--version"], { encoding: "utf8" }).trim(), "1.1.0");
  assert.equal(execFileSync(process.execPath, [linkPath, "--version"], { encoding: "utf8" }).trim(), "1.1.0");

  const cfg = JSON.parse(execFileSync(linkPath, ["--print-config", "cursor"], { encoding: "utf8" }));
  assert.equal(cfg.mcpServers.hopbase.url, "https://api.hop-base.com/mcp");
});
