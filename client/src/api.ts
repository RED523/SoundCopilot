import type { AppState, ChatResponse, PlayerState, StreamEvent, Track } from "../../shared/types";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers
    }
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error ?? `${response.status} ${response.statusText}`);
  }

  return response.json() as Promise<T>;
}

export function getState(): Promise<AppState> {
  return request<AppState>("/api/state");
}

export function sendChat(text: string): Promise<ChatResponse> {
  return request<ChatResponse>("/api/chat", {
    method: "POST",
    body: JSON.stringify({ text })
  });
}

export function updatePlayer(player: Partial<PlayerState>): Promise<PlayerState> {
  return request<PlayerState>("/api/player", {
    method: "POST",
    body: JSON.stringify(player)
  });
}

export function playTrack(track: Track): Promise<PlayerState> {
  return request<PlayerState>("/api/play", {
    method: "POST",
    body: JSON.stringify(track)
  });
}

export function connectStream(onEvent: (event: StreamEvent) => void): WebSocket {
  const protocol = window.location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${protocol}://${window.location.host}/stream`);
  socket.addEventListener("message", (event) => {
    onEvent(JSON.parse(event.data) as StreamEvent);
  });
  return socket;
}
