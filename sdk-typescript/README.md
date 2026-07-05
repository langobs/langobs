# @langobs/sdk

TypeScript/Node.js SDK for [LangObs](https://github.com/langobs/langobs) — real-time observability and debugging for AI agents.

## Install

```bash
npm install @langobs/sdk
```

With peer dependencies for your AI provider:

```bash
npm install @langobs/sdk openai                  # for OpenAI
npm install @langobs/sdk @anthropic-ai/sdk       # for Anthropic
```

## Prerequisites

Start the LangObs server first:

```bash
pip install langobs-server
langobs-server
# Server running at http://localhost:8766
```

Then open the dashboard at `http://localhost:5173`.

## Usage

### Option 1: Auto-instrument (recommended)

```typescript
import { autoInstrument } from '@langobs/sdk';

autoInstrument(); // patches OpenAI + Anthropic Node SDKs

// All subsequent calls are traced automatically
import OpenAI from 'openai';
const client = new OpenAI();
const response = await client.chat.completions.create({ ... });
```

### Option 2: trace() wrapper

```typescript
import { init, trace } from '@langobs/sdk';

init({ serverUrl: 'ws://localhost:8766/ws' });

const myAgent = trace(
  async (query: string) => {
    const result = await callLLM(query);
    return result;
  },
  { name: 'my_agent' }
);
```

## Configuration

```typescript
import { init } from '@langobs/sdk';

init({
  serverUrl: 'ws://localhost:8766/ws',   // LangObs server WebSocket URL
  httpUrl: 'http://localhost:8766',       // LangObs server HTTP URL
  sessionName: 'my-agent-v2',            // Optional: name shown in dashboard
});
```

## Design Principles

- **Never throws** — all SDK operations are wrapped in try/catch. Your agent always runs.
- **Non-blocking** — async, buffered batch sends. Minimal overhead.
- **Graceful degradation** — if the server isn't running, events are silently dropped.

## License

MIT
