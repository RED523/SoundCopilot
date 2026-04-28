export type ThemeMode = "dark" | "light";

export type Track = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  url?: string;
  coverUrl?: string;
  source: "netease" | "local" | "mock";
};

export type Message = {
  id: string;
  role: "user" | "dj" | "system";
  text: string;
  createdAt: string;
  track?: Track;
  tracks?: Track[];
};

export type PlayerState = {
  currentTrack: Track | null;
  queue: Track[];
  isPlaying: boolean;
  volume: number;
  position: number;
  updatedAt: string;
};

export type AppState = {
  player: PlayerState;
  messages: Message[];
  tasteTags: string[];
};

export type ChatResponse = {
  message: Message;
  player: PlayerState;
};

export type StreamEvent =
  | { type: "state"; payload: AppState }
  | { type: "message"; payload: Message }
  | { type: "player"; payload: PlayerState };
