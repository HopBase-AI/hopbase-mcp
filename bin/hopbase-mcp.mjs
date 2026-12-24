#!/usr/bin/env node
/**
 * HopBase MCP stdio-to-Streamable-HTTP bridge & config helper.
 *
 * Zero external dependencies (Node >= 18 built-in fetch).
 * Forwards newline-delimited JSON-RPC 2.0 messages over stdio to
 * POST https://api.hop-base.com/mcp with optional Authorization: Bearer <key>.
 *
 * Handshake (`initialize`, `ping`) and `tools/list` work without an API key,
 * enabling automated MCP directory inspection (Glama, Smithery, PulseMCP).
 * Tool execution (`tools/call`) requires `HOPBASE_API_KEY` (or `--api-key`).
 */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const VERSION = "1.1.0";
const DEFAULT_ENDPOINT = "https://api.hop-base.com/mcp";

function parseArgs(argv) {
  const opts = {
    endpoint: process.env.HOPBASE_MCP_URL || DEFAULT_ENDPOINT,
    apiKey: process.env.HOPBASE_API_KEY || "",
    help: false,
    version: false,
    printConfig: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "-v" || a === "--version") opts.version = true;
    else if (a === "--endpoint" && argv[i + 1]) opts.endpoint = argv[++i];
    else if (a.startsWith("--endpoint=")) opts.endpoint = a.slice("--endpoint=".length);
    else if (a === "--api-key" && argv[i + 1]) opts.apiKey = argv[++i];
    else if (a.startsWith("--api-key=")) opts.apiKey = a.slice("--api-key=".length);
    else if (a === "--print-config" && argv[i + 1]) opts.printConfig = argv[++i];
    else if (a.startsWith("--print-config=")) opts.printConfig = a.slice("--print-config=".length);
  }
  return opts;
}

const CLIENT_CONFIGS = {
  "claude-code": {
    mcpServers: {
      hopbase: {
        type: "http",
        url: DEFAULT_ENDPOINT,
        headers: { Authorization: "Bearer ${HOPBASE_API_KEY}" },
      },
    },
  },
  cursor: {
    mcpServers: {
      hopbase: {
        url: DEFAULT_ENDPOINT,
        headers: { Authorization: "Bearer ${env:HOPBASE_API_KEY}" },
      },
    },
  },
  windsurf: {
    mcpServers: {
      hopbase: {
        serverUrl: DEFAULT_ENDPOINT,
        headers: { Authorization: "Bearer ${HOPBASE_API_KEY}" },
      },
    },
  },
  cline: {
    mcpServers: {
      hopbase: {
        type: "streamableHttp",
        url: DEFAULT_ENDPOINT,
        headers: { Authorization: "Bearer ${HOPBASE_API_KEY}" },
      },
    },
  },
  "claude-desktop": {
    mcpServers: {
      hopbase: {
        command: "npx",
        args: ["-y", "github:HopBase-AI/hopbase-mcp"],
        env: { HOPBASE_API_KEY: "<your-hopbase-api-key>" },
      },
    },
  },
  "cherry-studio": {
    mcpServers: {
      hopbase: {
        type: "streamableHttp",
        baseUrl: DEFAULT_ENDPOINT,
        headers: { Authorization: "Bearer <your-hopbase-api-key>" },
      },
    },
  },
};

function printHelp() {
  process.stdout.write(
    [
      `hopbase-mcp v${VERSION} — HopBase AI Gateway MCP Bridge (com.hop-base/mcp)`,
      "",
      "Usage:",
      "  HOPBASE_API_KEY=sk-... hopbase-mcp              Start MCP stdio-to-HTTP bridge",
      "  hopbase-mcp --print-config <client>             Print ready-to-paste MCP JSON config",
      "  hopbase-mcp --version                           Print version",
      "",
      "Supported <client> names for --print-config:",
      `  ${Object.keys(CLIENT_CONFIGS).join(", ")}`,
      "",
      "Environment variables:",
      "  HOPBASE_API_KEY   HopBase API key (optional for initialize & tools/list; required for tools/call)",
      `  HOPBASE_MCP_URL   Override remote MCP endpoint (default: ${DEFAULT_ENDPOINT})`,
      "",
      "Docs: https://hop-base.com/en/docs/getting-started/ai-agent#mcp",
      "",
    ].join("\n")
  );
}

export async function forwardJsonRpc(rawLine, { endpoint = DEFAULT_ENDPOINT, apiKey = "", fetchImpl = fetch } = {}) {
  let msg;
  try {
    msg = JSON.parse(rawLine);
  } catch (err) {
    return JSON.stringify({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: `Parse error: ${err.message}` },
    });
  }

  const isNotification = msg && typeof msg === "object" && !("id" in msg);
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "User-Agent": `hopbase-mcp/${VERSION}`,
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  let resp;
  try {
    resp = await fetchImpl(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(msg),
    });
  } catch (err) {
    if (isNotification) return null;
    return JSON.stringify({
      jsonrpc: "2.0",
      id: msg.id ?? null,
      error: { code: -32603, message: `Network error reaching ${endpoint}: ${err.message}` },
    });
  }

  const text = await resp.text();
  if (isNotification || resp.status === 202 || resp.status === 204 || !text.trim()) {
    return null;
  }

  try {
    const parsed = JSON.parse(text);
    if (parsed && parsed.jsonrpc === "2.0") {
      return JSON.stringify(parsed);
    }
    const errMsg =
      parsed?.error?.message ||
      parsed?.message ||
      `HTTP ${resp.status} from ${endpoint}`;
    return JSON.stringify({
      jsonrpc: "2.0",
      id: msg.id ?? null,
      error: {
        code: resp.status === 401 ? -32001 : -32000,
        message: errMsg,
        data: { status: resp.status, code: parsed?.error?.code || null },
      },
    });
  } catch {
    return JSON.stringify({
      jsonrpc: "2.0",
      id: msg.id ?? null,
      error: {
        code: -32603,
        message: `Non-JSON response (HTTP ${resp.status}) from ${endpoint}`,
      },
    });
  }
}

async function runStdioBridge(opts) {
  process.stdin.setEncoding("utf8");
  let buffer = "";
  let chain = Promise.resolve();

  const enqueueLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    chain = chain.then(async () => {
      const reply = await forwardJsonRpc(trimmed, opts);
      if (reply !== null) {
        process.stdout.write(reply + "\n");
      }
    });
  };

  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    while (true) {
      const nl = buffer.indexOf("\n");
      if (nl === -1) break;
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      enqueueLine(line);
    }
  });

  process.stdin.on("end", () => {
    if (buffer.trim()) enqueueLine(buffer);
  });
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }
  if (opts.version) {
    process.stdout.write(`${VERSION}\n`);
    process.exit(0);
  }
  if (opts.printConfig) {
    const cfg = CLIENT_CONFIGS[opts.printConfig];
    if (!cfg) {
      process.stderr.write(
        `Unknown client "${opts.printConfig}". Supported: ${Object.keys(CLIENT_CONFIGS).join(", ")}\n`
      );
      process.exit(1);
    }
    process.stdout.write(JSON.stringify(cfg, null, 2) + "\n");
    process.exit(0);
  }
  runStdioBridge(opts);
}
