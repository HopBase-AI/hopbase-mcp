# HopBase MCP Server (`com.hop-base/mcp`)

[![MCP Registry](https://img.shields.io/badge/MCP_Registry-com.hop--base%2Fmcp-blue)](https://registry.modelcontextprotocol.io/v0.1/servers?search=hop-base)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[HopBase](https://hop-base.com) is an enterprise AI gateway unifying 160+ text, coding, reasoning, image, video, and speech models — including Claude, OpenAI GPT / Codex, Google Gemini, DeepSeek, Qwen, GLM, Kimi, Grok, Kling, Seedance, Seedream, Midjourney, and MiniMax Hailuo — behind one API surface ([model catalog](https://hop-base.com/models) · [official list prices](https://hop-base.com/pricing)).

This repository provides:

1. **Remote Streamable HTTP MCP Endpoint (`https://api.hop-base.com/mcp`)** — zero-install hosted MCP server registered in the Official MCP Registry as `com.hop-base/mcp`.
2. **Zero-Dependency Stdio-to-HTTP Bridge (`hopbase-mcp`)** — lightweight Node.js (`>= 18`) CLI & Docker container for MCP clients and directories that expect `stdio` transport (Claude Desktop, Glama, Smithery, local agent runners).
3. **Copy-Paste Client Configurations** for Claude Code, Cursor, Windsurf, Cline / Roo Code, Claude Desktop, and Cherry Studio.

---

## Available Read-Only Tools

Every tool is **strictly read-only** and scoped to the calling `HOPBASE_API_KEY`. Handshake (`initialize`, `ping`) and `tools/list` require **no API key**, allowing MCP directories and IDEs to discover schemas prior to authentication.

| Tool | Description |
| --- | --- |
| `list_models` | Lists every model ID enabled for the calling API key along with effective pricing |
| `get_model_limits` | Returns documented endpoints, supported parameters, context/output limits, and source doc URLs for a given model ID |
| `search_docs` | Full-text search across [HopBase integration docs](https://hop-base.com/en/docs) by model ID, parameter name, or error code (`lang`: `en`, `zh-cn`, `zh-tw`, `es`, `ja`) |
| `get_balance` | Returns account USD balance and the calling API key's spend-cap usage |
| `get_key_info` | Returns key name, attached model groups, spend cap, concurrency cap, expiry, and status |
| `get_usage` | Returns request counts, token totals, and billed USD cost for the calling key (default last 7 days, up to 92 days; filterable by date range, platform, or model) |

> **Note:** Model inference never goes through MCP. Keep chat, image, video, and audio inference calls on the gateway protocol endpoints (`https://api.hop-base.com/v1` for OpenAI/media protocols, `https://api.hop-base.com` for Anthropic Messages). See [hop-base.com/llms.txt](https://hop-base.com/llms.txt).

---

## Quick Setup by Client

Create an API key in the [HopBase Console](https://api.hop-base.com/login) and export it locally:

```bash
export HOPBASE_API_KEY="sk-..."
```

### 1. Claude Code (Remote HTTP — Recommended)

```bash
claude mcp add --transport http hopbase https://api.hop-base.com/mcp \
  --header "Authorization: Bearer $HOPBASE_API_KEY"
```

For a team-shared `.mcp.json` checked into Git (no hardcoded secret — Claude Code expands `${HOPBASE_API_KEY}` at startup), copy [`examples/claude-code.mcp.json`](examples/claude-code.mcp.json):

```json
{
  "mcpServers": {
    "hopbase": {
      "type": "http",
      "url": "https://api.hop-base.com/mcp",
      "headers": { "Authorization": "Bearer ${HOPBASE_API_KEY}" }
    }
  }
}
```

### 2. Cursor (`.cursor/mcp.json` or `~/.cursor/mcp.json`)

Copy [`examples/cursor.mcp.json`](examples/cursor.mcp.json):

```json
{
  "mcpServers": {
    "hopbase": {
      "url": "https://api.hop-base.com/mcp",
      "headers": { "Authorization": "Bearer ${env:HOPBASE_API_KEY}" }
    }
  }
}
```

### 3. Windsurf (`~/.codeium/windsurf/mcp_config.json`)

Copy [`examples/windsurf.mcp.json`](examples/windsurf.mcp.json):

```json
{
  "mcpServers": {
    "hopbase": {
      "serverUrl": "https://api.hop-base.com/mcp",
      "headers": { "Authorization": "Bearer ${HOPBASE_API_KEY}" }
    }
  }
}
```

### 4. Cline / Roo Code (`cline_mcp_settings.json`)

Copy [`examples/cline.mcp.json`](examples/cline.mcp.json):

```json
{
  "mcpServers": {
    "hopbase": {
      "type": "streamableHttp",
      "url": "https://api.hop-base.com/mcp",
      "headers": { "Authorization": "Bearer ${HOPBASE_API_KEY}" }
    }
  }
}
```

### 5. Cherry Studio

Add a **Streamable HTTP** MCP server with URL `https://api.hop-base.com/mcp` and header `Authorization: Bearer <your-hopbase-api-key>`, or import [`examples/cherry-studio.mcp.json`](examples/cherry-studio.mcp.json).

### 6. Claude Desktop & Stdio-Only Clients (`npx` Zero-Dependency Bridge)

For MCP hosts that only spawn local `stdio` processes, run the built-in Node.js (`>= 18`) bridge directly from GitHub (`examples/claude-desktop.json`):

```json
{
  "mcpServers": {
    "hopbase": {
      "command": "npx",
      "args": ["-y", "github:HopBase-AI/hopbase-mcp"],
      "env": {
        "HOPBASE_API_KEY": "sk-..."
      }
    }
  }
}
```

You can also print any client snippet from the CLI:

```bash
npx -y github:HopBase-AI/hopbase-mcp --print-config cursor
```

---

## Registry & Directory Manifests

- **Official MCP Registry:** [`server.json`](server.json) (`com.hop-base/mcp`)
- **Glama MCP Directory:** [`glama.json`](glama.json) + [`Dockerfile`](Dockerfile)
- **Smithery:** [`smithery.yaml`](smithery.yaml)

## Verification & Local Tests

```bash
npm test
```

Runs unit tests plus an end-to-end `stdio` handshake (`initialize` → `notifications/initialized` → `tools/list`) against `https://api.hop-base.com/mcp`.

## Resources

- **AI Agent & MCP Integration Guide:** [hop-base.com/en/docs/getting-started/ai-agent](https://hop-base.com/en/docs/getting-started/ai-agent)
- **Documentation:** [hop-base.com/en/docs](https://hop-base.com/en/docs)
- **Model Catalog:** [hop-base.com/models](https://hop-base.com/models)
- **Official List Prices & Open Dataset:** [hop-base.com/pricing](https://hop-base.com/pricing) · [HopBase-AI/llm-api-pricing](https://github.com/HopBase-AI/llm-api-pricing)
- **Machine-Readable Contract (`llms.txt`):** [hop-base.com/llms.txt](https://hop-base.com/llms.txt)
- **Support:** support@hop-base.com

## License

Released under the [MIT License](LICENSE).
