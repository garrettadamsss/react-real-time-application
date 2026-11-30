# 5. Server implementation

This chapter implements a small **Node.js** server using the [`ws`](https://github.com/websockets/ws) package. The same concepts apply to Deno, Bun, Go, or Elixir; only APIs differ.

## Project layout (suggested)

```text
real-time-app/
  client/          # Vite + React
  server/
    src/
      index.ts
      protocol.ts
      rooms.ts
    package.json
```

Run client and server concurrently in development.

## Install server dependencies

```bash
cd server
npm init -y
npm install ws
npm install -D typescript @types/ws tsx
```

`package.json` scripts:

```json
{
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "start": "tsx src/index.ts"
  }
}
```

## Minimal WebSocket server

```typescript
import { WebSocketServer, WebSocket } from "ws";
import type { ClientMessage, ServerMessage } from "./protocol";

const PORT = 8080;
const wss = new WebSocketServer({ port: PORT });

wss.on("connection", (ws: WebSocket) => {
  send(ws, { type: "pong", ts: Date.now() });

  ws.on("message", (data) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(data));
    } catch {
      send(ws, { type: "error", code: "BAD_JSON", message: "Invalid JSON" });
      return;
    }

    handleClientMessage(ws, parsed);
  });

  ws.on("close", () => {
    // remove from rooms, update presence
  });
});

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function handleClientMessage(ws: WebSocket, raw: unknown) {
  // validate with Zod — omitted for brevity
  const msg = raw as ClientMessage;

  switch (msg.type) {
    case "chat/send":
      broadcastRoom(msg.roomId, {
        type: "chat/message",
        id: crypto.randomUUID(),
        roomId: msg.roomId,
        userId: "anonymous",
        text: msg.text,
        at: new Date().toISOString(),
      });
      break;
    case "ping":
      send(ws, { type: "pong", ts: msg.ts });
      break;
    default:
      send(ws, { type: "error", code: "UNKNOWN", message: "Unknown type" });
  }
}

console.log(`WebSocket server on ws://localhost:${PORT}`);
```

## Room registry and broadcast

```typescript
import type { WebSocket } from "ws";

const roomMembers = new Map<string, Set<WebSocket>>();

export function joinRoom(ws: WebSocket, roomId: string) {
  if (!roomMembers.has(roomId)) roomMembers.set(roomId, new Set());
  roomMembers.get(roomId)!.add(ws);
}

export function leaveRoom(ws: WebSocket, roomId: string) {
  roomMembers.get(roomId)?.delete(ws);
}

export function broadcastRoom(roomId: string, msg: ServerMessage) {
  const members = roomMembers.get(roomId);
  if (!members) return;
  const payload = JSON.stringify(msg);
  for (const client of members) {
    if (client.readyState === WebSocket.OPEN) client.send(payload);
  }
}
```

On `room/join` / `room/leave`, update the map and emit `room/presence`.

## HTTP + WebSocket on one port

Browsers often need REST on the same host. Use Node `http`:

```typescript
import { createServer } from "http";
import { WebSocketServer } from "ws";

const server = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200);
    res.end("ok");
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server });

server.listen(8080);
```

Vite dev server can proxy `/ws` to `8080` (see client `vite.config.ts` below).

## Authentication

### Cookie session (same site)

During upgrade, parse cookies from `req.headers.cookie` and validate session before attaching handlers. Reject with close code `1008` if invalid:

```typescript
wss.on("connection", (ws, req) => {
  const user = authenticate(req);
  if (!user) {
    ws.close(1008, "Unauthorized");
    return;
  }
  (ws as WebSocket & { userId: string }).userId = user.id;
});
```

### Bearer token in query (simple dev)

```typescript
const url = new URL(req.url ?? "", "http://localhost");
const token = url.searchParams.get("token");
```

Rotate tokens quickly; prefer short-lived tickets.

## React client URL (Vite proxy)

`client/vite.config.ts`:

```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/ws": {
        target: "ws://localhost:8080",
        ws: true,
      },
    },
  },
});
```

Hook URL:

```typescript
const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
const url = `${protocol}//${window.location.host}/ws`;
```

## Quick start: end-to-end chat

**Server:** `room/join` on connect message, then `chat/send` broadcasts.

**Client:**

```tsx
function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const { status, send } = useWebSocket({
    url: "ws://localhost:5173/ws", // via proxy
    onMessage: (data) => {
      const msg = parseServerMessage(data);
      if (msg.type === "chat/message") {
        setMessages((prev) => [...prev, msg]);
      }
    },
  });

  useEffect(() => {
    if (status === "open") {
      send({ type: "room/join", roomId: "general" });
    }
  }, [status, send]);

  return (
    <>
      <ConnectionBadge status={status} />
      <MessageList messages={messages} />
      <ChatInput send={send} />
    </>
  );
}
```

## Socket.IO (when to use it)

**Socket.IO** adds fallbacks (long polling), namespaces, built-in reconnect, and rooms API. Tradeoffs: larger client bundle, proprietary protocol on top of Engine.IO.

Use Socket.IO when:

- You must support **old proxies** that break WebSockets
- You want **batteries-included** rooms and acks

Use raw `ws` when:

- You control infrastructure and want **minimal dependencies**
- You integrate with **non-JS** clients that speak RFC 6455

## Bridging to databases and pub/sub

A single Node process holds in-memory room state. For multiple server instances:

1. Publish each outbound message to **Redis Pub/Sub** or **NATS**
2. Every instance subscribes and forwards to its local connections

```mermaid
flowchart LR
  WS1[Node instance 1] --> Redis[(Redis)]
  WS2[Node instance 2] --> Redis
  WS1 --> C1[Clients]
  WS2 --> C2[Clients]
```

Sticky sessions alone are **not** enough for broadcast—you need shared fan-out.

## Next step

Harden connections in [chapter 6](./06-reconnection-backpressure-and-errors.md).