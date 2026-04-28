import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AppState, Message, PlayerState, Track } from "../../shared/types";

const dataDir = path.resolve(process.cwd(), ".soundcopilot");
const statePath = path.join(dataDir, "state.json");

const fallbackTracks: Track[] = [
  {
    id: "mock-if-bread",
    title: "If",
    artist: "Bread",
    duration: 158,
    source: "mock"
  },
  {
    id: "mock-dreams-fleetwood-mac",
    title: "Dreams",
    artist: "Fleetwood Mac",
    duration: 254,
    source: "mock"
  },
  {
    id: "mock-fade-into-you-mazzy-star",
    title: "Fade Into You",
    artist: "Mazzy Star",
    duration: 295,
    source: "mock"
  }
];

export const defaultState: AppState = {
  player: {
    currentTrack: fallbackTracks[0],
    queue: fallbackTracks.slice(1),
    isPlaying: false,
    volume: 0.72,
    position: 0,
    updatedAt: new Date().toISOString()
  },
  messages: [
    {
      id: "welcome",
      role: "dj",
      text: "This is SoundCopilot. Tell me the hour, the weather in your head, or the scene you are walking into, and I will build the next few songs around it.",
      createdAt: new Date().toISOString(),
      track: fallbackTracks[0]
    }
  ],
  tasteTags: ["jazz-hiphop", "neo-classical", "90s", "j-rock", "post-punk"]
};

let stateCache: AppState | null = null;

export async function loadState(): Promise<AppState> {
  if (stateCache) return stateCache;

  try {
    const raw = await readFile(statePath, "utf8");
    stateCache = JSON.parse(raw) as AppState;
  } catch {
    stateCache = defaultState;
    await saveState(stateCache);
  }

  return stateCache;
}

export async function saveState(state: AppState): Promise<void> {
  stateCache = state;
  await mkdir(dataDir, { recursive: true });
  await writeFile(statePath, JSON.stringify(state, null, 2));
}

export async function addMessage(message: Message): Promise<AppState> {
  const state = await loadState();
  const next = {
    ...state,
    messages: [...state.messages.slice(-39), message]
  };
  await saveState(next);
  return next;
}

export async function updatePlayer(player: Partial<PlayerState>): Promise<AppState> {
  const state = await loadState();
  const next = {
    ...state,
    player: {
      ...state.player,
      ...player,
      updatedAt: new Date().toISOString()
    }
  };
  await saveState(next);
  return next;
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function fallbackQueue(): Track[] {
  return fallbackTracks;
}
