import { WebSocket } from "ws";
import type { ServerMessage } from "./protocol.js";

const roomMembers = new Map<string, Set<WebSocket>>();

const socketRooms = new WeakMap<WebSocket, Set<string>>();

function trackRoom(ws: WebSocket, roomId: string) {
  if (!roomMembers.has(roomId)) {
    roomMembers.set(roomId, new Set());
  }
  roomMembers.get(roomId)!.add(ws);

  if (!socketRooms.has(ws)) {
    socketRooms.set(ws, new Set());
  }
  socketRooms.get(ws)!.add(roomId);
}

export function joinRoom(ws: WebSocket, roomId: string) {
  trackRoom(ws, roomId);
  publishPresence(roomId);
}

export function leaveRoom(ws: WebSocket, roomId: string) {
  roomMembers.get(roomId)?.delete(ws);
  socketRooms.get(ws)?.delete(roomId);
  publishPresence(roomId);
}

export function removeSocket(ws: WebSocket) {
  const rooms = socketRooms.get(ws);
  if (!rooms) return;
  for (const roomId of rooms) {
    roomMembers.get(roomId)?.delete(ws);
    publishPresence(roomId);
  }
  socketRooms.delete(ws);
}

export function broadcastRoom(roomId: string, msg: ServerMessage) {
  const members = roomMembers.get(roomId);
  if (!members) return;
  const payload = JSON.stringify(msg);
  for (const client of members) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function publishPresence(roomId: string) {
  const count = roomMembers.get(roomId)?.size ?? 0;
  broadcastRoom(roomId, { type: "room/presence", roomId, count });
}