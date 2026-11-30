# 6. Reconnection, backpressure, and errors

Production real-time apps spend much of their complexity on **what happens when the network is imperfect**. This chapter covers automatic reconnect, heartbeats, outbound queues, and catching up after downtime.

## Why connections drop

- User switches Wi‑Fi or cellular
- Laptop sleep
- Proxy idle timeout
- Server deploy or crash
- Tab backgrounded (mobile browsers throttle timers)

Your UI and state machine should assume **intermittent `closed`** is normal.

## Exponential backoff reconnect

Never reconnect in a tight loop. Increase delay between attempts up to a cap:

```typescript
function useReconnectingWebSocket(url: string) {
  const attemptRef = useRef(0);
  const timeoutRef = useRef<number>();

  useEffect(() => {
    let ws: WebSocket;
    let cancelled = false;

    function connect() {
      ws = new WebSocket(url);

      ws.addEventListener("open", () => {
        attemptRef.current = 0;
        setStatus("open");
      });

      ws.addEventListener("close", () => {
        setStatus("closed");
        if (cancelled) return;
        const delay = Math.min(30_000, 1000 * 2 ** attemptRef.current);
        attemptRef.current += 1;
        timeoutRef.current = window.setTimeout(connect, delay);
      });
    }

    connect();

    return () => {
      cancelled = true;
      clearTimeout(timeoutRef.current);
      ws?.close();
    };
  }, [url]);
}
```

Add **jitter** (`delay * (0.5 + Math.random())`) so many tabs do not thundering-herd the server.

## Heartbeats (application-level)

Browsers do not expose WebSocket ping from JavaScript reliably. Send periodic **`ping`** messages; server replies with **`pong`**. If no `pong` within timeout, close and let reconnect logic run.

```typescript
useEffect(() => {
  if (status !== "open") return;
  const interval = window.setInterval(() => {
    send({ type: "ping", ts: Date.now() });
  }, 25_000);
  // Reset this timer whenever you receive `pong` for the matching `ping`.
  const watchdog = window.setTimeout(() => {
    wsRef.current?.close(4000, "heartbeat timeout");
  }, 35_000);

  return () => {
    clearInterval(interval);
    clearTimeout(watchdog);
  };
}, [status, send]);
```

Set proxy `read_timeout` **above** your heartbeat interval (see chapter 2).

## Outbound queue while offline

If the user sends while `status !== "open"`, choose a policy:

| Policy | UX | Risk |
|--------|-----|------|
| Block send | Clear “offline” message | User frustration |
| Queue + flush on open | Better UX | Duplicate if server already processed |
| Drop | Simple | Data loss |

Queued messages should carry **clientId**; on reconnect, server dedupes by `clientId` or client treats ack as success.

```typescript
const outboundQueue = useRef<ClientMessage[]>([]);

const send = useCallback((msg: ClientMessage) => {
  const ws = wsRef.current;
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  } else {
    outboundQueue.current.push(msg);
  }
}, []);

// On open: flush queue
function flush() {
  const ws = wsRef.current;
  if (ws?.readyState !== WebSocket.OPEN) return;
  for (const msg of outboundQueue.current) {
    ws.send(JSON.stringify(msg));
  }
  outboundQueue.current = [];
}
```

## Catch-up after reconnect

In-memory React state may be stale. Strategies:

### 1. HTTP snapshot

On `open`, `fetch('/api/rooms/general/messages?since=...')` and merge by `id`.

### 2. Server replay

Client sends:

```typescript
{ type: "sync/request", roomId, sinceSeq: lastSeq }
```

Server streams missed `chat/message` events then `sync/complete`.

### 3. Full reset

Simplest for small rooms: clear messages and reload last N from API.

## Online / offline browser events

Combine WebSocket status with `navigator.onLine`:

```typescript
useEffect(() => {
  const handle = () => setBrowserOnline(navigator.onLine);
  window.addEventListener("online", handle);
  window.addEventListener("offline", handle);
  return () => {
    window.removeEventListener("online", handle);
    window.removeEventListener("offline", handle);
  };
}, []);
```

Show a single banner: “You’re offline” when either flag is false.

## Backpressure

If the server sends faster than the client can paint, you risk jank. Mitigations:

- **Batch** updates in `requestAnimationFrame` or `queueMicrotask`
- **Throttle** high-frequency metrics (e.g. 10 Hz max)
- **Sample** cursor positions in collaborative apps

```typescript
const pending = useRef<ServerMessage[]>([]);
const raf = useRef<number>();

function scheduleFlush(dispatch: (action: { type: "append_many"; messages: ServerMessage[] }) => void) {
  if (raf.current) return;
  raf.current = requestAnimationFrame(() => {
    const batch = pending.current.splice(0);
    raf.current = undefined;
    dispatch({ type: "append_many", messages: batch });
  });
}
```

## Error handling matrix

| Event | Client action |
|-------|----------------|
| `error` message `UNAUTHORIZED` | Stop reconnect; redirect to login |
| `error` `RATE_LIMITED` | Back off longer |
| Parse failure | Log, metric, ignore message |
| Close `1008` | Do not reconnect until credentials fixed |
| Close `1006` | Reconnect with backoff |

## State machine (recommended)

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> connecting: mount / url change
  connecting --> open: onopen
  connecting --> reconnecting: onclose
  open --> reconnecting: onclose
  reconnecting --> connecting: after backoff
  open --> closing: unmount
  closing --> idle
```

Encode this in a reducer or XState if the app grows; small hooks can use `status` union types.

## Next step

Verify behavior in [chapter 7](./07-testing-and-debugging.md).