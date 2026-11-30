# 3. React hooks and connection lifecycle

## Goals

A React integration should:

1. Open the WebSocket when the app (or feature) mounts and close on unmount
2. Expose **connection status** to the UI
3. Avoid **reconnecting on every render** when dependencies change unnecessarily
4. Avoid **stale closures** in message handlers
5. Share one socket across components when appropriate

## Anti-pattern: socket in component body

```tsx
// ❌ Creates a new WebSocket every render
function Chat() {
  const ws = new WebSocket("ws://localhost:8080");
  return <ChatUI ws={ws} />;
}
```

Every render leaks a connection. Always tie creation to **`useEffect`** or a module-level manager.

## Pattern A: `useWebSocket` hook (single consumer)

```tsx
import { useCallback, useEffect, useRef, useState } from "react";

export type ConnectionStatus = "connecting" | "open" | "closing" | "closed";

type UseWebSocketOptions = {
  url: string;
  enabled?: boolean;
  onMessage?: (data: unknown) => void;
  protocols?: string | string[];
};

export function useWebSocket({
  url,
  enabled = true,
  onMessage,
  protocols,
}: UseWebSocketOptions) {
  const [status, setStatus] = useState<ConnectionStatus>("closed");
  const wsRef = useRef<WebSocket | null>(null);
  const onMessageRef = useRef(onMessage);

  onMessageRef.current = onMessage;

  const send = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setStatus("closed");
      return;
    }

    setStatus("connecting");
    const ws = new WebSocket(url, protocols);
    wsRef.current = ws;

    const handleOpen = () => setStatus("open");
    const handleClose = () => {
      setStatus("closed");
      wsRef.current = null;
    };
    const handleMessage = (event: MessageEvent) => {
      let parsed: unknown = event.data;
      if (typeof event.data === "string") {
        try {
          parsed = JSON.parse(event.data);
        } catch {
          /* leave as string */
        }
      }
      onMessageRef.current?.(parsed);
    };

    ws.addEventListener("open", handleOpen);
    ws.addEventListener("close", handleClose);
    ws.addEventListener("message", handleMessage);

    return () => {
      setStatus("closing");
      ws.removeEventListener("open", handleOpen);
      ws.removeEventListener("close", handleClose);
      ws.removeEventListener("message", handleMessage);
      ws.close(1000, "component unmounted");
    };
  }, [url, enabled, protocols]);

  return { status, send, socket: wsRef };
}
```

### Dependency array discipline

Including a non-memoized `onMessage` in the effect deps **reconnects** on every parent render. The **ref pattern** (`onMessageRef`) keeps the latest callback without reopening the socket.

Changing `url` should reconnect—that is usually intentional (different room or environment).

### Strict Mode (development)

React 18 Strict Mode **double-mounts** effects in development. You will see connect → cleanup → connect. That is expected; production mounts once. Ensure cleanup calls `ws.close()` so you do not leak handles.

## Pattern B: reducer for message history

For chat UIs, lifting messages into a **reducer** keeps updates predictable:

```tsx
type ChatAction =
  | { type: "append"; message: ChatMessage }
  | { type: "set_status"; status: ConnectionStatus }
  | { type: "reset" };

function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "append":
      return { ...state, messages: [...state.messages, action.message] };
    case "set_status":
      return { ...state, status: action.status };
    case "reset":
      return { messages: [], status: "closed" };
    default:
      return state;
  }
}
```

Wire `onMessage` to `dispatch({ type: "append", message })` after validation.

## Pattern C: Context provider (many consumers)

```tsx
import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from "react";

type WebSocketContextValue = {
  status: ConnectionStatus;
  send: (payload: unknown) => void;
};

const WebSocketContext = createContext<WebSocketContextValue | null>(null);

export function WebSocketProvider({
  url,
  children,
}: {
  url: string;
  children: ReactNode;
}) {
  const { status, send } = useWebSocket({ url });

  const value = useMemo(() => ({ status, send }), [status, send]);

  return (
    <WebSocketContext.Provider value={value}>
      {children}
    </WebSocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(WebSocketContext);
  if (!ctx) throw new Error("useSocket requires WebSocketProvider");
  return ctx;
}
```

Place the provider **high enough** to cover all real-time UI (often near the router layout), but **not** at the root if only one route needs a socket—that avoids holding a connection on public pages.

## Pattern D: module singleton (optional)

For very large apps, a small class outside React owns the socket and notifies subscribers:

```typescript
type Listener = (msg: unknown) => void;

class RealtimeClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();

  connect(url: string) {
    this.ws = new WebSocket(url);
    this.ws.addEventListener("message", (ev) => {
      const data = JSON.parse(String(ev.data));
      this.listeners.forEach((l) => l(data));
    });
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  send(payload: unknown) {
    this.ws?.send(JSON.stringify(payload));
  }
}

export const realtime = new RealtimeClient();
```

In React:

```tsx
useEffect(() => {
  return realtime.subscribe((msg) => {
    if (isChatMessage(msg)) dispatch({ type: "append", message: msg });
  });
}, []);
```

Use this when multiple bundles or micro-frontends must share one physical connection.

## UI binding

Map `status` to clear UX:

| Status | Suggested UI |
|--------|----------------|
| `connecting` | Skeleton or disabled input |
| `open` | Normal input; optional “Live” badge |
| `closed` | Banner + retry; queue outbound or block send |
| `closing` | Disable send briefly |

```tsx
function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const color =
    status === "open"
      ? "green"
      : status === "connecting"
        ? "yellow"
        : "gray";
  return <span style={{ color }}>{status}</span>;
}
```

## Sending from forms

Do not send on every keystroke unless you debounce (e.g. typing indicators at 300 ms):

```tsx
function ChatInput({ send }: { send: (p: unknown) => void }) {
  const [text, setText] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    send({ type: "chat/send", text });
    setText("");
  }

  return (
    <form onSubmit={handleSubmit}>
      <input value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit">Send</button>
    </form>
  );
}
```

## Common bugs

| Symptom | Cause | Fix |
|---------|-------|-----|
| Infinite reconnect loop | Effect deps include unstable objects | Narrow deps; use refs for callbacks |
| State never updates | Mutating array in place | Reducer or functional `setState` |
| Duplicate messages | Strict Mode + missing id dedup | Idempotent message `id` on server |
| Memory leak | No `removeEventListener` / no `close` | Always return cleanup from effect |
| Stale user in handler | Closure over old `userId` | Ref for `userId` or reducer |

## Splitting “connection” from “subscription”

After `open`, send a **subscribe** message:

```typescript
send({ type: "room/join", roomId: "general" });
```

When `roomId` changes, send `room/leave` then `room/join`—either in a dedicated effect or inside the hook when a `roomId` param changes without changing the physical URL.

## Next step

Define your wire format in [chapter 4](./04-message-design-and-typescript.md), then implement the server in [chapter 5](./05-server-implementation.md).