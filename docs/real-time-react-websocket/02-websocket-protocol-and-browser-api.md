# 2. WebSocket protocol and browser API

## Protocol essentials (RFC 6455)

WebSockets start as HTTP/1.1 (or HTTP/2 in some stacks) and **upgrade** to a persistent, message-framed protocol.

### Handshake (simplified)

**Client request:**

```http
GET /chat HTTP/1.1
Host: example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
```

**Server response (success):**

```http
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

After `101`, the connection is no longer HTTP request/response pairs—it exchanges **frames** (text, binary, ping, pong, close).

### URLs

| Scheme | Meaning |
|--------|---------|
| `ws://host/path` | Cleartext (local dev only) |
| `wss://host/path` | TLS — use in production |

Path and query matter for routing and auth, e.g. `wss://api.example.com/ws?room=lobby` or cookies sent automatically on same-site requests.

### Message types

- **Text frames** — UTF-8; typical for JSON
- **Binary frames** — Protobuf, MsgPack, images; lower parse cost at scale
- **Ping/Pong** — Keepalive; browsers may not expose ping API directly—you often implement application-level heartbeats

### Closing

Either side sends a close frame with a code. React apps should listen to `onclose` and transition UI to “disconnected” or “reconnecting.”

Common close codes:

| Code | Meaning |
|------|---------|
| 1000 | Normal closure |
| 1001 | Going away (tab closed) |
| 1006 | Abnormal (no close frame)—common on network drop |
| 1008 | Policy violation (e.g. auth failed) |
| 1011 | Server error |

## The browser `WebSocket` API

### Creating a socket

```typescript
const socket = new WebSocket("wss://example.com/ws");

socket.binaryType = "arraybuffer"; // default "blob" for binary frames
```

### Connection states (`readyState`)

| Constant | Value | Meaning |
|----------|-------|---------|
| `CONNECTING` | 0 | Handshake in progress |
| `OPEN` | 1 | Ready to send/receive |
| `CLOSING` | 2 | Close initiated |
| `CLOSED` | 3 | Done |

Check `socket.readyState === WebSocket.OPEN` before `send`.

### Events

```typescript
socket.onopen = (event) => {
  console.log("connected");
};

socket.onmessage = (event: MessageEvent) => {
  if (typeof event.data === "string") {
  const payload = JSON.parse(event.data);
    // handle payload
  }
};

socket.onerror = (event) => {
  // Often followed by onclose; use for logging, not sole source of truth
  console.error("websocket error", event);
};

socket.onclose = (event) => {
  console.log("closed", event.code, event.reason, event.wasClean);
};
```

Prefer **`addEventListener`** in libraries so multiple subscribers can attach without overwriting `onmessage`.

### Sending data

```typescript
socket.send(JSON.stringify({ type: "chat", text: "hello" }));

// Binary
const bytes = new Uint8Array([1, 2, 3]);
socket.send(bytes);
```

`send` throws or buffers depending on state; if the socket is not `OPEN`, queue on the client or drop with metrics (see chapter 6).

### Subprotocols

```typescript
const socket = new WebSocket("wss://example.com/ws", ["json", "v1"]);
```

Server must select one protocol in the response. Useful for **API versioning** at the wire level.

## WebSocket vs `fetch` and cookies

For **same-origin** `wss://` on `https://` app:

- Cookies marked `HttpOnly` go with the upgrade if `SameSite` and domain match
- Cross-origin WebSockets need the server to validate `Origin` header

For **cross-origin** SPAs, patterns include:

- Short-lived access token in query string on connect (tradeoff: logs may capture URL—prefer POST auth exchange first, then connect with a one-time ticket)
- Cookie on API subdomain with careful CORS and cookie attributes

## Proxies and infrastructure

Nginx, Cloudflare, and AWS ALB can proxy WebSockets if:

- `Upgrade` and `Connection` headers pass through
- **Idle timeouts** exceed your heartbeat interval (otherwise silent drops)

Example Nginx location snippet:

```nginx
location /ws {
  proxy_pass http://backend;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_read_timeout 3600s;
}
```

## Security checklist (transport)

1. TLS only in production (`wss://`)
2. Validate `Origin` on server
3. Authenticate before accepting upgrade or immediately after `onopen` with a challenge message
4. Cap message size (e.g. 64 KB) and rate per connection
5. Never `eval` message content; parse JSON with schema validation

## Minimal standalone client (no React)

Useful for debugging the server:

```typescript
function connect(url: string) {
  const ws = new WebSocket(url);

  ws.addEventListener("open", () => {
    ws.send(JSON.stringify({ type: "ping" }));
  });

  ws.addEventListener("message", (ev) => {
    console.log("←", ev.data);
  });

  return ws;
}
```

Run this from a small Vite page or browser console before integrating React.

## Next step

[Chapter 3](./03-react-hooks-and-connection-lifecycle.md) maps these events to `useEffect`, cleanup, and shared connection patterns in React.