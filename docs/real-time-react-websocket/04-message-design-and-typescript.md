# 4. Message design and TypeScript

## Why a protocol matters

Without an agreed schema, every `onmessage` handler becomes a chain of `if` checks and `as` casts. A **versioned, typed protocol** lets you:

- Parse safely on client and server
- Log and replay traffic in development
- Evolve the API with `v2` messages alongside `v1`

## Discriminated unions (recommended for JSON)

Use a required `type` field as the discriminator:

```typescript
export type ClientMessage =
  | { type: "chat/send"; roomId: string; text: string; clientId: string }
  | { type: "room/join"; roomId: string }
  | { type: "room/leave"; roomId: string }
  | { type: "ping"; ts: number };

export type ServerMessage =
  | { type: "chat/message"; id: string; roomId: string; userId: string; text: string; at: string }
  | { type: "room/presence"; roomId: string; count: number }
  | { type: "error"; code: string; message: string }
  | { type: "pong"; ts: number };
```

Narrowing in TypeScript:

```typescript
function handleServerMessage(msg: ServerMessage) {
  switch (msg.type) {
    case "chat/message":
      console.log(msg.text); // msg is narrowed
      break;
    case "error":
      console.error(msg.code, msg.message);
      break;
    default: {
      const _exhaustive: never = msg;
      return _exhaustive;
    }
  }
}
```

## Runtime validation

TypeScript erases at compile time. **Validate at the boundary** with Zod, Valibot, or similar:

```typescript
import { z } from "zod";

const chatMessageSchema = z.object({
  type: z.literal("chat/message"),
  id: z.string().uuid(),
  roomId: z.string(),
  userId: z.string(),
  text: z.string().max(4000),
  at: z.string().datetime(),
});

const serverMessageSchema = z.discriminatedUnion("type", [
  chatMessageSchema,
  z.object({
    type: z.literal("error"),
    code: z.string(),
    message: z.string(),
  }),
  // ... other variants
]);

export function parseServerMessage(raw: unknown): ServerMessage {
  return serverMessageSchema.parse(raw) as ServerMessage;
}
```

In `onmessage`:

```typescript
try {
  const msg = parseServerMessage(JSON.parse(String(event.data)));
  handleServerMessage(msg);
} catch (err) {
  console.warn("Invalid wire message", err);
}
```

## Versioning strategies

### 1. URL or subprotocol

`wss://api.example.com/v2/ws` or subprotocol `v2`.

### 2. Envelope wrapper

```typescript
type Envelope<T> = {
  v: 1;
  payload: T;
};
```

### 3. Parallel `type` namespaces

`chat/message` vs `chat/message@v2`—awkward but explicit.

Prefer **URL version** for breaking changes; use **additive fields** within a version when possible.

## Identifiers and ordering

Every server-originated event should have a stable **`id`** (UUID) so clients can deduplicate after reconnect.

For ordered logs, add **`seq`** per room or per user:

```typescript
{ type: "chat/message", id: "...", seq: 1042, ... }
```

Clients can request `since_seq` after reconnect (chapter 6).

## Error envelope

Never throw unstructured strings over the wire:

```typescript
{
  type: "error",
  code: "UNAUTHORIZED",
  message: "Token expired",
  correlationId?: "..."
}
```

Map `code` to user-facing copy in the UI layer.

## Client-generated IDs (optimistic UI)

```typescript
send({
  type: "chat/send",
  clientId: crypto.randomUUID(),
  roomId,
  text,
});
```

Server echoes `clientId` in the broadcast so the client can replace an optimistic row:

```typescript
{ type: "chat/message", id: serverId, clientId, ... }
```

## Typed hook wrapper

```typescript
import type { ClientMessage, ServerMessage } from "./protocol";

export function useTypedWebSocket(url: string) {
  const { status, send: rawSend } = useWebSocket({
    url,
    onMessage: (data) => {
      try {
        const msg = parseServerMessage(data);
        bus.emit(msg);
      } catch {
        /* log */
      }
    },
  });

  const send = (msg: ClientMessage) => rawSend(msg);

  return { status, send };
}
```

`bus` can be a tiny event emitter or `useSyncExternalStore` subscription for non-React listeners.

## Binary protocols (sketch)

At higher throughput, JSON parsing cost dominates. Options:

- **MessagePack** with shared schema
- **Protocol Buffers** with generated TS types
- **CBOR**

React integration stays the same; only `parse` and `send` change:

```typescript
socket.binaryType = "arraybuffer";
socket.send(encode(msg));
```

## Documentation as code

Keep `protocol.ts` (types) and `protocol.schema.ts` (Zod) next to each other and treat them as the **contract** between teams. Optionally generate OpenAPI-style markdown from Zod for non-TypeScript clients.

## Next step

Implement handlers for these messages on the server in [chapter 5](./05-server-implementation.md).