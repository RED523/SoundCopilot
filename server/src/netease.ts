import type { Track } from "../../shared/types";

type NeteaseSong = {
  id: number;
  name: string;
  ar?: Array<{ name: string }>;
  artists?: Array<{ name: string }>;
  al?: { name?: string; picUrl?: string };
  album?: { name?: string; picUrl?: string };
  dt?: number;
  duration?: number;
};

const apiBase = process.env.NETEASE_API_BASE ?? "http://localhost:3000";

function mapSong(song: NeteaseSong, url?: string): Track {
  const artists = song.ar ?? song.artists ?? [];
  const album = song.al ?? song.album;
  return {
    id: String(song.id),
    title: song.name,
    artist: artists.map((artist) => artist.name).join(", ") || "Unknown Artist",
    album: album?.name,
    duration: Math.round((song.dt ?? song.duration ?? 0) / 1000) || undefined,
    coverUrl: album?.picUrl,
    url,
    source: "netease"
  };
}

async function fetchJson<T>(pathname: string): Promise<T> {
  const url = new URL(pathname, apiBase);
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Netease API failed: ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as T;
}

export async function searchTracks(query: string): Promise<Track[]> {
  const payload = await fetchJson<{ result?: { songs?: NeteaseSong[] } }>(
    `/cloudsearch?keywords=${encodeURIComponent(query)}&limit=10`
  );

  return (payload.result?.songs ?? []).map((song) => mapSong(song));
}

export async function hydrateTrackUrl(track: Track): Promise<Track> {
  if (track.source !== "netease") return track;

  const payload = await fetchJson<{ data?: Array<{ id: number; url?: string }> }>(
    `/song/url?id=${encodeURIComponent(track.id)}`
  );
  const url = payload.data?.find((item) => String(item.id) === track.id)?.url;
  return { ...track, url };
}

export async function findFirstPlayable(query: string): Promise<Track | null> {
  const tracks = await searchTracks(query);
  if (!tracks[0]) return null;
  return hydrateTrackUrl(tracks[0]);
}
