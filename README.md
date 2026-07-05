<div align="center">

# LangObs

### Local-first debugger for Claude Code, MCP, and AI agents

**One pip install. OTel-native. Your traces never leave your machine.**

![LangObs Demo](https://raw.githubusercontent.com/langobs/langobs/main/demo.gif)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![PyPI SDK](https://img.shields.io/pypi/v/langobs-sdk?label=langobs-sdk&cacheSeconds=300)](https://pypi.org/project/langobs-sdk/)
[![PyPI Server](https://img.shields.io/pypi/v/langobs-server?label=langobs-server&cacheSeconds=300)](https://pypi.org/project/langobs-server/)
[![npm](https://img.shields.io/npm/v/@langobs/sdk)](https://www.npmjs.com/package/@langobs/sdk)

MIT licensed, forever.

[Quick Start](#quick-start) · [Claude Code in 60 Seconds](#debug-your-claude-code-session-in-60-seconds) · [Features](#features) · [VS Code Extension](#vs-code-extension) · [GitHub Actions CI](#github-actions-ci) · [Supported Frameworks](#supported-frameworks) · [MCP Integration](#mcp-integration) · [Examples](#examples) · [Contributing](#contributing)

</div>

---

## Why LangObs?

AI agents fail in opaque ways: wrong data, hallucinated numbers, runaway costs, corrupted memory. LangObs gives you a real-time debugging dashboard that makes every LLM call, tool execution, memory operation, and decision your agent makes visible, searchable, and replayable. Everything runs on your machine; no trace data is sent to a remote server.

## Quick Start

### 1. Install and run LangObs

```bash
pip install langobs-server
langobs
# Server: http://localhost:8766  |  Dashboard: http://localhost:8766/app
```

The `langobs` command starts the server and opens the dashboard in your browser. If you only want the server process (for example, in a script or CI), use `langobs-server` instead.

### 2. Install the Python SDK

```bash
pip install langobs-sdk
```

### 3. Add two lines to your agent

```python
from langobs_sdk import auto_instrument
auto_instrument()

# That's it. Open http://localhost:8766/app and run your agent.
```

### TypeScript / Node.js

```bash
npm install @langobs/sdk
```

```typescript
import { autoInstrument } from '@langobs/sdk';
autoInstrument();
```

## Debug your Claude Code session in 60 seconds

LangObs can ingest traces from Claude Code directly over OpenTelemetry, no SDK code required.

```bash
pip install langobs-server
langobs

# In the same shell, before starting Claude Code:
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:8766/v1/traces
export OTEL_EXPORTER_OTLP_PROTOCOL=http/json

claude
```

Open `http://localhost:8766/app` and your Claude Code session's tool calls, decisions, and costs appear in the trace graph in real time.

[screenshot: trace graph of a Claude Code session]

### Run from source (development)

```bash
git clone https://github.com/langobs/langobs
cd langobs
make install && make dev
# make dev starts the Vite dev server for dashboard hot-reload
# Server: http://localhost:8766  |  Dashboard (dev only): http://localhost:5173
```

The `:5173` dashboard is only available in this source-checkout, dev-server path. The pip-install path above serves the dashboard from the server itself at `:8766/app`.

## Features

### Core Observability

| Feature | Description |
|---------|-------------|
| **Real-time Trace Graph** | D3.js force-directed graph — every agent step as a node, click for full input/output |
| **Cost Analytics** | Per-model, per-step cost breakdown with cheaper-model suggestions |
| **Hallucination Detection** | Semantic comparison of tool outputs vs LLM responses, number transposition alerts |
| **Memory Inspector** | Version history, influence mapping, in-dashboard edit/delete for agent memory |
| **Session Replay** | VCR-style playback of any past run, shareable replay links |

### v0.2 — New Features

| Feature | Description |
|---------|-------------|
| **Reliability Score Badge** | 0–100 score (A/B/C/D) grading a session on hallucinations, errors, cost, and latency. Embeddable SVG badge for any README. |
| **Budget Guardrails** | Set per-session or per-model cost/token/call limits. Real-time alerts fire the moment a running agent crosses a threshold. |
| **Auto Test Generation** | One click turns any trace into a pytest fixture — captures inputs, outputs, and assertions so production failures become regression tests. |
| **LLM Model Comparison** | Replay any session with a different model and diff the outputs side-by-side. Compare cost, latency, and accuracy across GPT-4o, Claude, Gemini. |
| **Prompt Version Control** | Track every prompt edit, compare versions, and run A/B experiments across sessions — all without leaving the dashboard. |
| **Multi-Agent Topology Map** | Visual coordination graph for CrewAI, AutoGen, and custom multi-agent setups — see which agent called which, when, and at what cost. |
| **Air-Gap Privacy Mode** | Redact PII from traces before they reach the server. Full local-only mode with no external network calls. |
| **VS Code / Cursor Extension** | Inline cost and latency annotations on `@trace` decorated functions. Sidebar showing the last trace without leaving your editor. |
| **GitHub Actions CI** | Post a trace quality report as a PR comment — hallucination count, cost, reliability score, and test pass/fail. |

## VS Code Extension

Install from the VS Code Marketplace or build from source:

```bash
cd vscode-extension
npm install
npm run compile
# Then: Extensions panel → "Install from VSIX..." → select the generated .vsix
```

Features:
- Inline cost and latency annotations on any `@trace`-decorated function
- Sidebar panel with real-time trace feed
- Command palette: `LangObs: Show Last Trace`, `LangObs: Toggle Cost Annotations`
- Auto-connects to `http://localhost:8766` on startup (configurable)

## GitHub Actions CI

Add to any repo to get automatic trace quality checks on every PR:

```yaml
# .github/workflows/agent-check.yml
name: Agent Trace Check
on: [pull_request]

jobs:
  trace-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: langobs/langobs/.github/actions/langobs-check@v0.2.0
        with:
          script: python my_agent.py
          fail-on-hallucination: 'true'
          max-cost-usd: '0.10'
```

Posts a comment to the PR with: reliability score, hallucination count, total cost, and latency breakdown.

## Supported Frameworks

| Framework | Integration | How |
|-----------|-------------|-----|
| OpenAI | Auto | `auto_instrument()` |
| Anthropic | Auto | `auto_instrument()` |
| LangChain | Callback | `LangObsCallbackHandler` |
| CrewAI | Auto-detect | `auto_instrument()` |
| AutoGen | Auto-detect | `auto_instrument()` |
| Semantic Kernel | Filter | `instrument_semantic_kernel(kernel)` |
| Any Python | Decorator | `@trace(name="my_step")` |
| TypeScript/Node | Wrapper | `trace(fn, { name: "my_step" })` |
| MCP agents | Zero-code | `langobs-mcp` server |

## MCP Integration

Zero-code observability for Claude Desktop, Cursor, Windsurf, and any MCP-compatible agent.

```bash
pip install langobs-mcp
```

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "langobs": {
      "command": "langobs-mcp"
    }
  }
}
```

## Examples

See [`examples/`](./examples/) for six runnable demos:

- `demo_multi_step.py` — full showcase: 8+ steps, intentional hallucination, memory ops (no API key needed)
- `demo_multi_agent.py` — multi-agent topology: orchestrator spawning researcher + writer agents
- `demo_openai_agent.py` — minimal `@trace` usage
- `demo_anthropic_agent.py` — `auto_instrument()` usage
- `demo_langchain_agent.py` — LangChain callback handler
- `demo_recording.py` — 11-event VC research agent scenario built for screen recordings; mixes real and mocked LLM calls across three models

```bash
make demo
```

## Contributing

PRs welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md) for setup instructions and the architecture overview.

## License

MIT
