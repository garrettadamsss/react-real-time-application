export type ClientMessage =
  | { type: "chat/send"; roomId: string; text: string; clientId: string }
  | { type: "room/join"; roomId: string }
  | { type: "room/leave"; roomId: string }
  | { type: "ping"; ts: number };

export type ServerMessage =
  | {
      type: "chat/message";
      id: string;
      roomId: string;
      userId: string;
      text: string;
      at: string;
      clientId?: string;
    }
  | { type: "room/presence"; roomId: string; count: number }
  | { type: "error"; code: string; message: string }
  | { type: "pong"; ts: number };