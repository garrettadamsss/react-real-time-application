# react-real-time-application

Vite + React + TypeScript client with a small WebSocket chat demo, plus documentation for building real-time apps.

## Quick start

```bash
npm install
npm install --prefix server

# Client (port 5173) + WebSocket server (port 8080)
npm run dev:all
```

Open [http://localhost:5173](http://localhost:5173). Open a second tab to see messages and presence update in real time.

### Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Vite dev server only (needs `npm run dev:server` for chat) |
| `npm run dev:server` | WebSocket server on port 8080 |
| `npm run dev:all` | Both client and server |
| `npm run build` | Typecheck + production build |
| `npm run preview` | Preview production build |

Vite proxies browser requests from `/ws` to `ws://localhost:8080/ws` (see `vite.config.ts`).

## Project layout

```text
src/                 React app (chat UI, useWebSocket hook)
server/              Node WebSocket server (ws package)
docs/                In-depth WebSocket + React guide
```

## Guide

**[docs/real-time-react-websocket/README.md](./docs/real-time-react-websocket/README.md)** — architecture, hooks, protocol design, resilience, testing, and production.