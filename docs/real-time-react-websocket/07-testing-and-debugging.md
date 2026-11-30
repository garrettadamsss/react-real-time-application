# 7. Testing and debugging

## Debugging in the browser

### DevTools → Network → WS

Chrome and Firefox list WebSocket connections. Select one to see **frames** (sent/received), timing, and close code. Use this to confirm handshake, auth, and message flow before blaming React.

### Console logging wrapper

Wrap send/receive during development:

```typescript
function logFrame(direction: "→" | "←", data: unknown) {
  if (import.meta.env.DEV) {
    console.log(direction, data);
  }
}
```

### React DevTools

Inspect Context provider values (`status`) and component state (`messages`). If state looks correct but UI is wrong, the bug is render logic—not the socket.

## Mocking `WebSocket` in unit tests

Jest/Vitest run in jsdom, which may not implement WebSocket fully. **Mock** the constructor:

```typescript
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useWebSocket } from "./useWebSocket";

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static instances: MockWebSocket[] = [];
  readyState = MockWebSocket.CONNECTING;
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send = vi.fn();
  close = vi.fn(() => {
    this.readyState = 3;
    this.onclose?.();
  });

  simulateOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  simulateMessage(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
}

beforeEach(() => {
  MockWebSocket.instances = [];
  vi.stubGlobal("WebSocket", MockWebSocket);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useWebSocket", () => {
  it("calls onMessage when server sends", () => {
    const onMessage = vi.fn();
    const { result } = renderHook(() =>
      useWebSocket({ url: "ws://test", onMessage })
    );

    const ws = MockWebSocket.instances[0];
    act(() => ws.simulateOpen());
    act(() => ws.simulateMessage({ type: "pong", ts: 1 }));

    expect(onMessage).toHaveBeenCalledWith({ type: "pong", ts: 1 });
    expect(result.current.status).toBe("open");
  });
});
```

## Testing reducers and parsers

Keep **pure functions** (reducers, Zod parsers) fully unit-tested without sockets:

```typescript
it("dedupes by id", () => {
  const state = chatReducer(initial, { type: "append", message: msgA });
  const next = chatReducer(state, { type: "append", message: msgA });
  expect(next.messages).toHaveLength(1);
});
```

## Integration tests

### Option A: Real server in test

Start `ws` server on ephemeral port; point hook at `ws://localhost:PORT`; assert end-to-end send/receive. Use `beforeAll` / `afterAll` for lifecycle. Slower but high confidence.

### Option B: `msw` / custom WebSocket mock server

Libraries like `mock-socket` implement WebSocket in tests:

```bash
npm install -D mock-socket
```

```typescript
import { Server } from "mock-socket";

const mockServer = new Server("ws://localhost:1234");

mockServer.on("connection", (socket) => {
  socket.on("message", (data) => {
    socket.send(JSON.stringify({ type: "echo", data: JSON.parse(String(data)) }));
  });
});
```

Run tests against `ws://localhost:1234`.

## Component tests (Testing Library)

Render chat UI with a **fake context**:

```tsx
function renderWithSocket(value: WebSocketContextValue) {
  return render(
    <WebSocketContext.Provider value={value}>
      <ChatPanel />
    </WebSocketContext.Provider>
  );
}

it("disables input when closed", () => {
  renderWithSocket({ status: "closed", send: vi.fn() });
  expect(screen.getByRole("button", { name: /send/i })).toBeDisabled();
});
```

## Load and soak testing

Use **k6**, **Artillery**, or `ws` client scripts to open N connections and measure CPU/memory on the server. Watch for:

- File descriptor limits (`ulimit -n`)
- Heap growth from uncleaned room sets
- JSON parse time under broadcast storms

## Common production debug signals

| Signal | Tool |
|--------|------|
| Connection count | Prometheus gauge on server |
| Connect rate / errors | Log `close` codes aggregated |
| Message latency | Client `ping`/`pong` RTT histogram |
| Invalid messages | Counter `invalid_wire_format` |

Correlate with **deploy times** to catch proxy timeout misconfigurations.

## Checklist before closing a bug

1. Does Network tab show frames?
2. Is `readyState` OPEN when sending?
3. Is Strict Mode double-mount confusing logs?
4. Is validation rejecting valid messages?
5. Is CORS/cookie only affecting HTTP, not WS?

## Next step

Ship with confidence using [chapter 8](./08-production-checklist-and-alternatives.md).