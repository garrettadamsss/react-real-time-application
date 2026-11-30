import { useCallback, useEffect, useState } from "react";
import "./App.css";
import { parseServerMessage, type ServerMessage } from "./realtime/protocol";
import { useWebSocket } from "./realtime/useWebSocket";
import { getWebSocketUrl } from "./realtime/wsUrl";

const ROOM_ID = "general";

type ChatMessage = Extract<ServerMessage, { type: "chat/message" }>;

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [presence, setPresence] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const onMessage = useCallback((data: unknown) => {
    const msg = parseServerMessage(data);
    if (!msg) return;

    switch (msg.type) {
      case "chat/message":
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        break;
      case "room/presence":
        setPresence(msg.count);
        break;
      case "error":
        setError(msg.message);
        break;
      default:
        break;
    }
  }, []);

  const { status, send } = useWebSocket({
    url: getWebSocketUrl(),
    onMessage,
  });

  useEffect(() => {
    if (status === "open") {
      setError(null);
      send({ type: "room/join", roomId: ROOM_ID });
    }
  }, [status, send]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || status !== "open") return;

    send({
      type: "chat/send",
      roomId: ROOM_ID,
      text: trimmed,
      clientId: crypto.randomUUID(),
    });
    setText("");
  }

  const canSend = status === "open" && text.trim().length > 0;

  return (
    <div className="app">
      <header className="header">
        <h1>Real-time chat</h1>
        <span className={`status status--${status}`} aria-live="polite">
          {status}
        </span>
      </header>

      {presence !== null && (
        <p className="hint">{presence} connected in #{ROOM_ID}</p>
      )}

      {error && <p className="hint" role="alert">{error}</p>}

      <ul className="messages" aria-label="Chat messages">
        {messages.length === 0 && (
          <li className="hint">No messages yet. Say hello.</li>
        )}
        {messages.map((msg) => (
          <li key={msg.id} className="message">
            <time dateTime={msg.at}>{new Date(msg.at).toLocaleTimeString()}</time>
            <strong>{msg.userId}</strong>: {msg.text}
          </li>
        ))}
      </ul>

      <form className="form" onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder={
            status === "open" ? "Type a message…" : "Waiting for connection…"
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={status !== "open"}
          autoComplete="off"
        />
        <button type="submit" disabled={!canSend}>
          Send
        </button>
      </form>

      <p className="hint">
        Run <code>npm run dev:all</code> to start Vite and the WebSocket server
        together.
      </p>
    </div>
  );
}