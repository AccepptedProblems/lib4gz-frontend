/** What the connection needs of a socket. A browser `WebSocket` is one. */
export interface SocketLike {
  send(text: string): void;
  close(code?: number, reason?: string): void;
}

/** What a socket tells the connection. An error is always followed by a close, so it is not listened to. */
export interface SocketEvents {
  open(): void;
  message(data: unknown): void;
  close(code: number, reason: string): void;
}

/** Opens a socket to `url` that reports to `on`. */
export type SocketFactory = (url: string, on: SocketEvents) => SocketLike;

/** Runs `fn` after `ms`; the returned function cancels it. */
export type After = (ms: number, fn: () => void) => () => void;

/** The browser's own socket. The one place this folder touches `WebSocket`, and only when a screen calls it. */
export const browserSocket: SocketFactory = (url, on) => {
  const ws = new WebSocket(url);
  ws.onopen = () => on.open();
  ws.onmessage = e => on.message(e.data);
  ws.onclose = e => on.close(e.code, e.reason);
  return ws;
};
