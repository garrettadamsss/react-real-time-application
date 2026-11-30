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

  return { status, send };
}