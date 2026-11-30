# Real-Time React with WebSockets

This guide walks from TCP and the WebSocket handshake through production-ready React patterns: typed messages, custom hooks, server setup, reconnection, scaling, and testing. Each chapter builds on the previous one; you can read linearly or jump via the table of contents.

## Who this is for

You know React (hooks, effects, context) and want **bidirectional, low-latency** updates in the browser—not polling. You are comfortable with JavaScript or TypeScript. No prior WebSocket experience is required.

## What you will build (conceptually)

By the end you should be able to:

- Choose between raw WebSockets, Socket.IO, and other transports for your constraints
- Run a small Node server that pushes events to many React clients
- Keep connection state, subscriptions, and UI in sync without memory leaks or stale closures
- Define a versioned message protocol and handle reconnects safely
- Ship with auth, observability, and load-aware deployment in mind

## Table of contents

| # | Chapter | Focus |
|---|---------|--------|
| 1 | [Overview and architecture](./01-overview-and-architecture.md) | Real-time goals, topology, when to use WebSockets |
| 2 | [Protocol and browser API](./02-websocket-protocol-and-browser-api.md) | Handshake, frames, `WebSocket` API, security |
| 3 | [React hooks and lifecycle](./03-react-hooks-and-connection-lifecycle.md) | Effects, refs, context, avoiding common bugs |
| 4 | [Messages and TypeScript](./04-message-design-and-typescript.md) | Discriminated unions, validation, versioning |
| 5 | [Server implementation](./05-server-implementation.md) | Node `ws`, rooms, broadcast, auth at connection time |
| 6 | [Resilience](./06-reconnection-backpressure-and-errors.md) | Backoff, heartbeats, queueing, offline UX |
| 7 | [Testing and debugging](./07-testing-and-debugging.md) | Unit tests, integration, DevTools |
| 8 | [Production and alternatives](./08-production-checklist-and-alternatives.md) | Proxies, scaling, SSE, Socket.IO, Ably/Pusher |

## Suggested learning path

```mermaid
flowchart LR
  A[01 Architecture] --> B[02 Browser API]
  B --> C[03 React hooks]
  C --> D[04 Types]
  D --> E[05 Server]
  E --> F[06 Resilience]
  F --> G[07 Testing]
  G --> H[08 Production]
```

**Fast path (weekend):** Chapters 1–3 + the minimal chat in chapter 5’s “Quick start” section.

**Production path:** Read all chapters; implement chapter 4’s protocol before scaling traffic.

## Conventions in this guide

- Client examples use **React 18+** and **TypeScript** unless noted. Plain JavaScript differs only by removing type annotations.
- `ws://` appears in local examples; production uses **`wss://`** behind TLS.
- Environment variables use `import.meta.env` (Vite). For Create React App, substitute `process.env.REACT_APP_*`.

## Related standards

- [RFC 6455](https://datatracker.ietf.org/doc/html/rfc6455) — The WebSocket Protocol
- [MDN: WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket)