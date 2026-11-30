import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { ClientMessage, ServerMessage } from "./protocol.js";
import {
  broadcastRoom,
  joinRoom,
  leaveRoom,
  removeSocket,
} from "./rooms.js";

const PORT = Number(process.env.PORT) || 8080;

type AuthedSocket = WebSocket & { userId: string };

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function isClientMessage(raw: unknown): raw is ClientMessage {
  return (
    typeof raw === "object" &&
    raw !== null &&
    "type" in raw &&
    typeof (raw as { type: unknown }).type === "string"
  );
}

const server = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  const userId = `user-${randomUUID().slice(0, 8)}`;
  (ws as AuthedSocket).userId = userId;

  ws.on("message", (data) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(data));
    } catch {
      send(ws, { type: "error", code: "BAD_JSON", message: "Invalid JSON" });
      return;
    }

    if (!isClientMessage(parsed)) {
      send(ws, { type: "error", code: "BAD_MESSAGE", message: "Unknown shape" });
      return;
    }

    handleClientMessage(ws as AuthedSocket, parsed);
  });

  ws.on("close", () => {
    removeSocket(ws);
  });
});

function handleClientMessage(ws: AuthedSocket, msg: ClientMessage) {
  switch (msg.type) {
    case "room/join":
      joinRoom(ws, msg.roomId);
      break;
    case "room/leave":
      leaveRoom(ws, msg.roomId);
      break;
    case "chat/send": {
      const text = msg.text.trim();
      if (!text || text.length > 4000) {
        send(ws, {
          type: "error",
          code: "VALIDATION",
          message: "Message must be 1–4000 characters",
        });
        return;
      }
      broadcastRoom(msg.roomId, {
        type: "chat/message",
        id: randomUUID(),
        roomId: msg.roomId,
        userId: ws.userId,
        text,
        at: new Date().toISOString(),
        clientId: msg.clientId,
      });
      break;
    }
    case "ping":
      send(ws, { type: "pong", ts: msg.ts });
      break;
    default:
      send(ws, { type: "error", code: "UNKNOWN", message: "Unknown type" });
  }
}

server.listen(PORT, () => {
  console.log(`HTTP + WebSocket server listening on http://localhost:${PORT}`);
  console.log(`WebSocket path: ws://localhost:${PORT}/ws`);
});