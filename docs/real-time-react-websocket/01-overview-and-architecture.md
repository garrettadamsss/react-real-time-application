# 1. Overview and architecture

## What “real-time” means in a React app

Real-time UX means the UI updates **soon after** something changes on the server or another user’s client—typically within tens to hundreds of milliseconds, without the user refreshing or clicking “Reload.” Examples:

- Live chat and presence (“typing…”, online indicators)
- Collaborative documents and cursors
- Dashboards and trading tiles
- Notifications and inbox counters
- Multiplayer game state

React does not provide a transport. You choose how the browser receives events: **HTTP polling**, **long polling**, **Server-Sent Events (SSE)**, or **WebSockets**. This guide focuses on **WebSockets** because they are full-duplex (client and server can send at any time) and efficient for high-frequency or chatty workloads.

## Request/response vs persistent connection

| Approach | Direction | Typical use | Latency / overhead |
|----------|-----------|-------------|-------------------|
| REST fetch on interval | Client → server | Simple dashboards | High latency; wastes bandwidth |
| Long polling | Mostly server → client | Legacy “push” | Better than poll; connection churn |
| SSE (`EventSource`) | Server → client only | Live feeds, logs | Simple; no client binary uploads on same channel |
| WebSocket | Bidirectional | Chat, games, sync | Low overhead after handshake |

If you only need **server → browser** updates and can use HTTP/2, SSE is often simpler. Choose WebSockets when the **client must push often** or you want one socket for mixed message types.

## High-level architecture

```mermaid
flowchart TB
  subgraph clients [React clients]
    A[App + WebSocket hook]
    B[App + WebSocket hook]
  end
  subgraph edge [Edge]
    LB[Load balancer / reverse proxy]
  end
  subgraph origin [Origin]
    WS[WebSocket server]
    API[REST / GraphQL API]
    DB[(Database / pub-sub)]
  end
  A -->|wss://| LB
  B -->|wss://| LB
  LB --> WS
  A -->|https://| LB
  B -->|https://| LB
  LB --> API
  WS --> DB
  API --> DB
```

In small projects, one Node process serves both HTTP and WebSocket on the same port. In production, TLS terminates at the proxy; the browser talks `wss://` and `https://` to the same host to avoid mixed-content and cookie issues.

## WebSocket in the browser stack

1. **TCP** connection to host:port
2. **TLS** (for `wss://`)
3. **HTTP Upgrade** request (`Connection: Upgrade`, `Upgrade: websocket`)
4. **WebSocket** frames for text or binary messages until close

React sits above step 4: your hook opens `WebSocket`, parses JSON (or binary), and updates state. React re-renders components subscribed to that state.

## Components of a well-designed real-time React app

### 1. Transport layer

A module that owns the socket: connect, send, close, and event callbacks. It should **not** import React—easier to test and reuse.

### 2. Message protocol

Agreed JSON shape (or binary schema) with a `type` field, versioning, and error envelopes. See [chapter 4](./04-message-design-and-typescript.md).

### 3. React integration

- Custom hook (`useWebSocket`) exposing `status`, `lastMessage`, `sendMessage`
- Optional **Context** so deep trees do not prop-drill the socket
- **Refs** for callbacks and latest handlers to avoid reconnecting on every render

See [chapter 3](./03-react-hooks-and-connection-lifecycle.md).

### 4. Server

Authenticates the upgrade, maps connections to users/rooms, fans out events. See [chapter 5](./05-server-implementation.md).

### 5. Resilience

Reconnect with exponential backoff, heartbeats, idempotent “hello” after reconnect. See [chapter 6](./06-reconnection-backpressure-and-errors.md).

## When WebSockets are a poor fit

- **Mostly read-only feeds** — SSE or cache + invalidation may suffice
- **Strict corporate proxies** — Some block WebSockets; fall back to SSE or polling
- **Huge binary streams** — Consider WebRTC or dedicated media servers
- **Serverless-only backend** — Long-lived sockets need a always-on host or a managed service (Ably, Pusher, AWS API Gateway WebSocket + Lambda with caveats)

## Security overview

- Use **`wss://`** in production so messages are encrypted on the wire
- **Authenticate during the HTTP Upgrade** (cookies, query token, or `Sec-WebSocket-Protocol`)—do not send long-lived secrets in every message if avoidable
- **Validate and size-limit** every incoming message on the server
- **Origin checks** and rate limits reduce abuse
- **CORS** applies to HTTP, not the WebSocket handshake itself; still align cookie `SameSite` and host with your API

Details appear in [chapter 2](./02-websocket-protocol-and-browser-api.md) and [chapter 8](./08-production-checklist-and-alternatives.md).

## Mental model: one connection per tab

Each browser tab that mounts your hook typically holds **one** `WebSocket`. Multiple components should **share** that connection via context or a module singleton—not open five sockets to the same URL.

## Next step

Read [chapter 2](./02-websocket-protocol-and-browser-api.md) for the handshake and the browser `WebSocket` API, then [chapter 3](./03-react-hooks-and-connection-lifecycle.md) to wire it into React safely.