import "dotenv/config";
import "./proxy";
import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import type { Message, StreamEvent, Track } from "../../shared/types";
import { decideNextMove } from "./dj";
import { findFirstPlayable, hydrateTrackUrl, searchTracks } from "./netease";
import { addMessage, fallbackQueue, loadState, makeId, updatePlayer } from "./state";

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/stream" });
const port = Number(process.env.PORT ?? 8787);

app.use(cors());
app.use(express.json());

function broadcast(event: StreamEvent): void {
  const payload = JSON.stringify(event);
  for (const client of wss.clients) {
    if (client.readyState === client.OPEN) {
      client.send(payload);
    }
  }
}

wss.on("connection", async (socket) => {
  socket.send(JSON.stringify({ type: "state", payload: await loadState() } satisfies StreamEvent));
});

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, name: "SoundCopilot" });
});

app.get("/api/now", async (_request, response) => {
  response.json((await loadState()).player);
});

app.get("/api/state", async (_request, response) => {
  response.json(await loadState());
});

app.get("/api/search", async (request, response) => {
  const query = String(request.query.q ?? "").trim();
  if (!query) {
    response.status(400).json({ error: "Query parameter q is required." });
    return;
  }

  try {
    response.json(await searchTracks(query));
  } catch (error) {
    response.status(502).json({
      error: error instanceof Error ? error.message : "Music search failed.",
      fallback: fallbackQueue()
    });
  }
});

app.get("/api/queue", async (_request, response) => {
  response.json((await loadState()).player.queue);
});

app.post("/api/queue", async (request, response) => {
  const track = request.body as Track;
  const state = await loadState();
  const next = await updatePlayer({ queue: [...state.player.queue, track] });
  broadcast({ type: "player", payload: next.player });
  response.json(next.player.queue);
});

app.post("/api/play", async (request, response) => {
  const track = request.body as Track;
  const hydrated = await hydrateSafely(track);
  const next = await updatePlayer({ currentTrack: hydrated, isPlaying: true, position: 0 });
  broadcast({ type: "player", payload: next.player });
  response.json(next.player);
});

app.post("/api/player", async (request, response) => {
  const next = await updatePlayer(request.body);
  broadcast({ type: "player", payload: next.player });
  response.json(next.player);
});

app.post("/api/chat", async (request, response) => {
  const text = String(request.body?.text ?? "").trim();
  if (!text) {
    response.status(400).json({ error: "Message text is required." });
    return;
  }

  const userMessage: Message = {
    id: makeId("user"),
    role: "user",
    text,
    createdAt: new Date().toISOString()
  };
  await addMessage(userMessage);
  broadcast({ type: "message", payload: userMessage });

  const state = await loadState();
  const decision = await decideNextMove(text, state);
  const searchQueries = collectSearchQueries(decision);
  const recommendedTracks = (await Promise.all(searchQueries.map((query) => findPlayableSafely(query))))
    .filter((track): track is Track => Boolean(track));
  const primaryTrack = recommendedTracks[0] ?? null;
  const playerState = recommendedTracks.length
    ? (await updatePlayer({
        currentTrack: state.player.currentTrack ?? primaryTrack,
        queue: dedupeTracks([...recommendedTracks, ...state.player.queue])
      })).player
    : state.player;

  const djMessage: Message = {
    id: makeId("dj"),
    role: "dj",
    text: decision.say,
    createdAt: new Date().toISOString(),
    track: primaryTrack ?? undefined,
    tracks: recommendedTracks.length ? recommendedTracks : undefined
  };
  await addMessage(djMessage);
  broadcast({ type: "message", payload: djMessage });
  broadcast({ type: "player", payload: playerState });

  response.json({ message: djMessage, player: playerState });
});

function collectSearchQueries(decision: Awaited<ReturnType<typeof decideNextMove>>): string[] {
  const queries = [...(decision.searches ?? []), ...(decision.search ? [decision.search] : [])]
    .map((query) => query.trim())
    .filter(Boolean);
  return [...new Set(queries)].slice(0, 5);
}

async function findPlayableSafely(query: string): Promise<Track | null> {
  try {
    return await findFirstPlayable(query);
  } catch {
    return fallbackQueue().find((track) => query.toLowerCase().includes(track.title.toLowerCase())) ?? fallbackQueue()[0];
  }
}

async function hydrateSafely(track: Track): Promise<Track> {
  try {
    return await hydrateTrackUrl(track);
  } catch {
    return track;
  }
}

function dedupeTracks(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  return tracks.filter((track) => {
    const key = `${track.source}:${track.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

server.listen(port, () => {
  console.log(`SoundCopilot server listening on http://localhost:${port}`);
});
