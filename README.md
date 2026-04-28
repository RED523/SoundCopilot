# SoundCopilot

SoundCopilot is a local personal DJ agent: a PWA music player, a chat interface, and a Node.js orchestration server.

## Requirements

- Node.js 20 or newer. This repo includes `.nvmrc`, so `nvm use` is the preferred setup.
- Optional: a running NeteaseCloudMusicApi service.
- Optional: a DeepSeek API key, or another OpenAI-compatible chat API key.

## Setup

```bash
nvm use
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`.

## Configuration

Set these in `.env`:

```bash
DEEPSEEK_API_KEY=your_key_here
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-chat
NETEASE_API_BASE=http://localhost:3000
PORT=8787
```

The server still supports the previous OpenAI-compatible variables:

```bash
OPENAI_API_KEY=your_key_here
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4.1-mini
```

If direct access to the AI provider is blocked, set your local proxy in `.env`:

```bash
HTTPS_PROXY=http://127.0.0.1:7897
HTTP_PROXY=http://127.0.0.1:7897
```

If no AI API key is configured, or the provider returns an invalid response, the DJ uses deterministic fallback responses. If Netease search fails, the app keeps running with a small mock queue.

## API

- `POST /api/chat` sends a user prompt and receives the DJ response plus player state.
- `GET /api/now` returns the player state.
- `GET /api/search?q=` searches tracks via NeteaseCloudMusicApi.
- `POST /api/play` starts a track.
- `GET /api/queue` returns the queue.
- `POST /api/queue` appends a track.
- `WS /stream` pushes state, player, and message events.
