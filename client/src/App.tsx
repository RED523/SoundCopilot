import {
  Heart,
  ListMusic,
  Mic,
  Pause,
  Play,
  Send,
  SkipBack,
  SkipForward,
  Square,
  Volume2
} from "lucide-react";
import { CSSProperties, FormEvent, PointerEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { AppState, Message, PlayerState, ThemeMode, Track } from "../../shared/types";
import { connectStream, getState, playTrack, sendChat, updatePlayer } from "./api";

const emptyPlayer: PlayerState = {
  currentTrack: null,
  queue: [],
  isPlaying: false,
  volume: 0.72,
  position: 0,
  updatedAt: new Date().toISOString()
};

export function App() {
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [player, setPlayer] = useState<PlayerState>(emptyPlayer);
  const [messages, setMessages] = useState<Message[]>([]);
  const [tasteTags, setTasteTags] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("connecting");
  const audioRef = useRef<HTMLAudioElement>(null);
  const mockAudioRef = useRef<{
    context: AudioContext;
    gain: GainNode;
    oscillators: OscillatorNode[];
    trackId: string;
  } | null>(null);
  const messageEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getState()
      .then(applyState)
      .then(() => setStatus("connected"))
      .catch((error) => setStatus(error.message));

    const socket = connectStream((event) => {
      if (event.type === "state") applyState(event.payload);
      if (event.type === "message") setMessages((current) => [...current, event.payload]);
      if (event.type === "player") setPlayer(event.payload);
    });

    socket.addEventListener("open", () => setStatus("connected"));
    socket.addEventListener("close", () => setStatus("offline"));
    return () => socket.close();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const currentTrack = player.currentTrack;
    audio.volume = player.volume;
    const shouldUseMockAudio = player.isPlaying && currentTrack?.source === "mock" && !currentTrack.url;

    if (shouldUseMockAudio) {
      audio.pause();
      startMockAudio(currentTrack.id, player.volume);
      return;
    }

    stopMockAudio();
    if (player.isPlaying && player.currentTrack?.url) {
      audio.play().catch(() => setStatus("tap play to start audio"));
    } else {
      audio.pause();
    }
  }, [player.currentTrack?.url, player.isPlaying, player.volume]);

  useEffect(() => {
    return () => stopMockAudio();
  }, []);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages.length]);

  const clock = useMemo(() => {
    const now = new Date();
    return {
      time: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      weekday: now.toLocaleDateString([], { weekday: "long" }),
      date: now.toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" }).toUpperCase()
    };
  }, [player.updatedAt]);

  function applyState(state: AppState) {
    setPlayer(state.player);
    setMessages(state.messages);
    setTasteTags(state.tasteTags);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;

    setDraft("");
    setStatus("thinking");
    try {
      const response = await sendChat(text);
      setPlayer(response.player);
      setStatus("connected");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "chat failed");
    }
  }

  async function togglePlay() {
    const isPlaying = !player.isPlaying;
    setPlayer((current) => ({ ...current, isPlaying }));
    try {
      await updatePlayer({ isPlaying });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "player update failed");
    }
  }

  async function chooseTrack(track: Track) {
    setStatus("loading track");
    try {
      setPlayer(await playTrack(track));
      setStatus("connected");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "play failed");
    }
  }

  function nextTrack() {
    const [next, ...rest] = player.queue;
    if (!next) return;
    setPlayer({ ...player, currentTrack: next, queue: rest, isPlaying: true, position: 0 });
    void playTrack(next);
  }

  function startMockAudio(trackId: string, volume: number) {
    const existing = mockAudioRef.current;
    if (existing?.trackId === trackId) {
      existing.gain.gain.setTargetAtTime(volume * 0.18, existing.context.currentTime, 0.08);
      if (existing.context.state === "suspended") void existing.context.resume();
      return;
    }

    stopMockAudio();

    const AudioContextClass = window.AudioContext || getWebkitAudioContext();
    const context = new AudioContextClass();
    const gain = context.createGain();
    const frequencies = mockChord(trackId);
    const oscillators = frequencies.map((frequency, index) => {
      const oscillator = context.createOscillator();
      oscillator.type = index === 0 ? "sine" : "triangle";
      oscillator.frequency.value = frequency;

      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 900 + index * 120;

      oscillator.connect(filter);
      filter.connect(gain);
      oscillator.start();
      return oscillator;
    });

    gain.gain.value = 0;
    gain.connect(context.destination);
    gain.gain.setTargetAtTime(volume * 0.18, context.currentTime, 0.12);
    mockAudioRef.current = { context, gain, oscillators, trackId };
  }

  function stopMockAudio() {
    const mockAudio = mockAudioRef.current;
    if (!mockAudio) return;

    const stopAt = mockAudio.context.currentTime + 0.12;
    mockAudio.gain.gain.setTargetAtTime(0, mockAudio.context.currentTime, 0.04);
    mockAudio.oscillators.forEach((oscillator) => oscillator.stop(stopAt));
    window.setTimeout(() => void mockAudio.context.close(), 180);
    mockAudioRef.current = null;
  }

  return (
    <main className="app-shell">
      <section className="station">
        <header className="topbar">
          <div className="brand">
            <img src="/avatar.svg" alt="" />
            <DotMatrixText value="SoundCopilot" variant="brand" />
          </div>
          <div className="top-actions">
            <button className="ghost-button">LOGIN</button>
            <div className="segmented" aria-label="Theme">
              <button className={theme === "dark" ? "active" : ""} onClick={() => setTheme("dark")}>
                DARK
              </button>
              <button className={theme === "light" ? "active" : ""} onClick={() => setTheme("light")}>
                LIGHT
              </button>
            </div>
          </div>
        </header>

        <section className="hero-panel">
          <DotMatrixText value={clock.time} variant="clock" className="clock" />
          <div className="weekday">{clock.weekday}</div>
          <div className="date">{clock.date}</div>
          <div className="on-air">
            <span />
            ON AIR
          </div>
        </section>

        <section className="transport">
          <div className="track-label">
            <div className={`bars ${player.isPlaying ? "is-playing" : ""}`} aria-hidden="true">
              <i /><i /><i /><i />
            </div>
            <div>
              <strong>{player.currentTrack?.title ?? "No track"}</strong>
              <span>{player.currentTrack?.artist ?? "Ask SoundCopilot for a set"}</span>
            </div>
          </div>
          <div className="controls">
            <IconButton label="Previous"><SkipBack size={18} /></IconButton>
            <IconButton label={player.isPlaying ? "Pause" : "Play"} onClick={togglePlay}>
              {player.isPlaying ? <Pause size={18} /> : <Play size={18} />}
            </IconButton>
            <IconButton label="Next" onClick={nextTrack}><SkipForward size={18} /></IconButton>
            <IconButton label="Stop" onClick={() => void updatePlayer({ isPlaying: false })}><Square size={16} /></IconButton>
            <IconButton label="Favorite"><Heart size={18} /></IconButton>
            <button className="pill"><ListMusic size={15} /> LIST</button>
          </div>
          <label className="volume">
            <Volume2 size={16} />
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={player.volume}
              onChange={(event) => {
                const volume = Number(event.target.value);
                setPlayer((current) => ({ ...current, volume }));
                void updatePlayer({ volume });
              }}
            />
          </label>
        </section>

        <section className="queue-bar">
          <span>QUEUE</span>
          <strong>{player.queue.length} TRACKS</strong>
        </section>

        <section className="profile">
          <div className="profile-heading">
            <img src="/avatar.svg" alt="" />
            <div>
              <h1>SoundCopilot</h1>
              <p>Your mood is my prompt. I hate algorithm. I have taste.</p>
            </div>
          </div>
          <div className="stats">
            <Stat label="ON AIR" value="24/7" />
            <Stat label="GENRES" value="∞" />
            <Stat label="LISTENER" value="1" />
          </div>
          <div className="tags">
            {tasteTags.map((tag) => <span key={tag}>{tag}</span>)}
          </div>
        </section>

        <section className="live-row">
          <div className="live-name"><span /> SoundCopilot</div>
          <strong>LIVE</strong>
        </section>

        <section className="workspace">
          <aside className="queue-list">
            {player.queue.map((track) => (
              <button key={`${track.source}-${track.id}`} onClick={() => chooseTrack(track)}>
                <Play size={15} />
                <span>
                  <strong>{track.title}</strong>
                  <small>{track.artist}</small>
                </span>
              </button>
            ))}
          </aside>

          <div className="chat-log">
            <div className="server-note">Connected to SoundCopilot server</div>
            {messages.map((message) => {
              const messageTracks = message.tracks ?? (message.track ? [message.track] : []);
              return (
                <article key={message.id} className={`message ${message.role}`}>
                  <div className="speaker">{message.role === "dj" ? "SOUNDCOPILOT" : "YOU"}</div>
                  <p>{message.text}</p>
                  {messageTracks.map((track) => (
                    <button key={`${track.source}-${track.id}`} className="track-card" onClick={() => chooseTrack(track)}>
                      <Play size={15} />
                      <span>
                        <strong>{track.title}</strong>
                        <small>{track.artist}</small>
                      </span>
                    </button>
                  ))}
                  <time>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
                </article>
              );
            })}
            <div ref={messageEndRef} />
          </div>
        </section>

        <form className="composer" onSubmit={submit}>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Say something to the DJ..."
          />
          <button type="button" className="round"><Mic size={20} /></button>
          <button type="submit" className="round primary"><Send size={19} /></button>
        </form>

        <footer>
          <span>SOUNDCOPILOT FM</span>
          <span>{status.toUpperCase()}</span>
        </footer>

        <audio
          ref={audioRef}
          src={player.currentTrack?.url}
          onEnded={nextTrack}
          onTimeUpdate={(event) => {
            const position = Math.round(event.currentTarget.currentTime);
            setPlayer((current) => ({ ...current, position }));
          }}
        />
      </section>
    </main>
  );
}

function mockChord(trackId: string): number[] {
  if (trackId.includes("dreams")) return [196, 246.94, 293.66, 369.99];
  if (trackId.includes("fade")) return [174.61, 220, 261.63, 329.63];
  return [164.81, 207.65, 246.94, 311.13];
}

function getWebkitAudioContext(): typeof AudioContext {
  return (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ?? AudioContext;
}

function IconButton({ label, children, onClick }: { label: string; children: ReactNode; onClick?: () => void }) {
  return (
    <button className="icon-button" aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

type DotMatrixVariant = "brand" | "clock";

const dotGlyphs: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "010", "010", "111"],
  "2": ["111", "001", "001", "111", "100", "100", "111"],
  "3": ["111", "001", "001", "111", "001", "001", "111"],
  "4": ["101", "101", "101", "111", "001", "001", "001"],
  "5": ["111", "100", "100", "111", "001", "001", "111"],
  "6": ["111", "100", "100", "111", "101", "101", "111"],
  "7": ["111", "001", "001", "010", "010", "010", "010"],
  "8": ["111", "101", "101", "111", "101", "101", "111"],
  "9": ["111", "101", "101", "111", "001", "001", "111"],
  ":": ["0", "1", "1", "0", "1", "1", "0"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10011", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["111", "010", "010", "010", "010", "010", "111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  " ": ["000", "000", "000", "000", "000", "000", "000"]
};

function DotMatrixText({
  value,
  variant,
  className = ""
}: {
  value: string;
  variant: DotMatrixVariant;
  className?: string;
}) {
  const characters = value.toUpperCase().split("");
  const matrixRef = useRef<HTMLSpanElement>(null);
  const frameRef = useRef<number | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [isPointerActive, setIsPointerActive] = useState(false);

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    };
  }, []);

  function scheduleInfluenceUpdate() {
    if (frameRef.current !== null) return;

    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      updateDotInfluence();
    });
  }

  function updateDotInfluence() {
    const matrix = matrixRef.current;
    if (!matrix) return;

    const matrixRect = matrix.getBoundingClientRect();
    const radius = variant === "clock"
      ? Math.max(132, matrixRect.width * 0.18)
      : Math.max(64, matrixRect.width * 0.16);
    const dots = matrix.querySelectorAll<HTMLElement>(".dot.on");

    dots.forEach((dot) => {
      const rect = dot.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const distance = Math.hypot(centerX - pointerRef.current.x, centerY - pointerRef.current.y);
      const normalized = Math.max(0, 1 - distance / radius);
      const eased = normalized * normalized * (3 - 2 * normalized);
      dot.style.setProperty("--lift", eased.toFixed(3));
    });
  }

  function resetDotInfluence() {
    const matrix = matrixRef.current;
    if (!matrix) return;

    matrix.querySelectorAll<HTMLElement>(".dot.on").forEach((dot) => {
      dot.style.setProperty("--lift", "0");
    });
  }

  function handlePointerMove(event: PointerEvent<HTMLSpanElement>) {
    const matrix = matrixRef.current;
    if (!matrix) return;

    const rect = matrix.getBoundingClientRect();
    pointerRef.current = { x: event.clientX, y: event.clientY };
    matrix.style.setProperty("--glow-x", `${event.clientX - rect.left}px`);
    matrix.style.setProperty("--glow-y", `${event.clientY - rect.top}px`);
    setIsPointerActive(true);
    scheduleInfluenceUpdate();
  }

  function handlePointerLeave() {
    setIsPointerActive(false);
    resetDotInfluence();
  }

  return (
    <span
      className={`dot-matrix dot-matrix--${variant} ${isPointerActive ? "is-pointer-active" : ""} ${className}`}
      ref={matrixRef}
      role="img"
      aria-label={value}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {characters.map((character, characterIndex) => {
        const rows = dotGlyphs[character] ?? dotGlyphs[" "];
        const columns = rows[0]?.length ?? 3;
        return (
          <span
            className="dot-character"
            key={`${character}-${characterIndex}`}
            style={{ "--dot-cols": columns } as CSSProperties}
            aria-hidden="true"
          >
            {rows.flatMap((row, rowIndex) =>
              row.split("").map((cell, columnIndex) => (
                <span
                  className={cell === "1" ? "dot on" : "dot"}
                  key={`${rowIndex}-${columnIndex}`}
                  aria-hidden="true"
                />
              ))
            )}
          </span>
        );
      })}
    </span>
  );
}
