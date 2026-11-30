# 8. Production checklist and alternatives

## Pre-launch checklist

### Transport and security

- [ ] All clients use **`wss://`** (TLS 1.2+)
- [ ] Auth validated on connect or first message; fail with close code **1008** when appropriate
- [ ] `Origin` header validated on server
- [ ] Message size limits and rate limits per IP / per user
- [ ] No secrets in client bundles; short-lived tokens only

### Infrastructure

- [ ] Reverse proxy WebSocket timeouts **> heartbeat interval**
- [ ] Health checks on HTTP path; graceful shutdown closes sockets with **1001**
- [ ] Horizontal scale uses **pub/sub** (Redis, NATS, etc.), not only sticky sessions
- [ ] File descriptor and memory limits monitored

### React client

- [ ] Single shared connection per tab where possible
- [ ] Reconnect with **exponential backoff + jitter**
- [ ] Heartbeats and offline UX
- [ ] Catch-up strategy after reconnect (HTTP or `sync/request`)
- [ ] Errors mapped to user-readable copy

### Observability

- [ ] Structured logs: `userId`, `roomId`, `connectionId`, `closeCode`
- [ ] Metrics: active connections, messages/sec, parse errors
- [ ] Client RUM: connection status transitions, RTT

### Compliance and abuse

- [ ] Input sanitization for chat HTML (prefer plain text)
- [ ] Moderation hooks (report, block, kick)
- [ ] Data retention policy for message logs

## Graceful shutdown (server)

On `SIGTERM`:

1. Stop accepting new TCP connections
2. Broadcast `server/restarting` if you want clients to pause UI
3. Close each WebSocket with code **1001**
4. Drain pub/sub and DB writers

```typescript
process.on("SIGTERM", () => {
  wss.clients.forEach((ws) => ws.close(1001, "Server shutting down"));
  wss.close(() => process.exit(0));
});
```

## Deployment patterns

| Pattern | Pros | Cons |
|---------|------|------|
| Single VM + Node | Simple | No redundancy |
| N instances + Redis pub/sub | Scales horizontally | Ops complexity |
| Managed realtime (Ably, Pusher, Supabase Realtime) | Fast time to market | Cost, vendor lock-in |
| AWS API Gateway WebSocket + Lambda | Serverless story | Cold start, state design |

## When not to use raw WebSockets

### Server-Sent Events (SSE)

**Best for:** live logs, stock tickers, notification streams (server → client only).

```typescript
const es = new EventSource("/api/stream");
es.onmessage = (e) => setData(JSON.parse(e.data));
```

Works over HTTP/2, simpler reconnect in browsers. No binary duplex.

### Long polling

Legacy fallback; higher latency and server load. Prefer SSE or WebSockets for new apps.

### Socket.IO

Adds namespaces, acks, fallbacks. Good default for teams that want ecosystem over minimal wire protocol.

### WebRTC

Peer-to-peer media and data channels; use for video/voice or ultra-low-latency P2P, not typical CRUD sync.

### GraphQL subscriptions (over WebSocket)

Apollo and similar use a WebSocket for GraphQL subscription protocol—fine if your API is already GraphQL.

## Feature comparison

| Feature | WebSocket (RFC 6455) | SSE | Socket.IO |
|---------|---------------------|-----|-----------|
| Bidirectional | Yes | No | Yes |
| Browser support | Excellent | Excellent | Excellent |
| Binary efficient | Yes | Text-oriented | Yes |
| Proxy issues | Some | Fewer | Fewer (fallback) |
| Custom protocol | You define | Event stream | Opinionated |

## Performance tips at scale

- Prefer **binary** encoding above ~1k msgs/sec per connection
- **Shard** rooms across channels to limit fan-out size
- **Coalesce** presence updates (send count every 2s, not per join)
- Use **CDN** only for static assets—not for WebSocket termination unless provider supports it

## Example production client config

```typescript
const WS_URL =
  import.meta.env.VITE_WS_URL ??
  `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws`;
```

Environment-specific URLs in CI/CD; never hardcode production hosts in source.

## Capstone: architecture you should recognize

By now your mental model should match this flow:

1. User opens React app → hook opens `wss` with credentials
2. Server authenticates upgrade → joins rooms
3. Typed messages flow both ways; Zod (or equivalent) guards boundaries
4. On drop, backoff reconnect + HTTP catch-up
5. Multiple server nodes share events through pub/sub

That stack supports chat, live dashboards, and collaborative features without rewriting transport for each feature.

## Further reading

- [MDN: Writing WebSocket client applications](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API/Writing_WebSocket_client_applications)
- [RFC 6455](https://datatracker.ietf.org/doc/html/rfc6455)
- [React docs: useEffect](https://react.dev/reference/react/useEffect)

Return to the [guide index](./README.md) for chapter links.