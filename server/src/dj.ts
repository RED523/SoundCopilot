import OpenAI from "openai";
import { z } from "zod";
import type { AppState, Track } from "../../shared/types";
import { fallbackQueue } from "./state";

const responseSchema = z.object({
  say: z.string().min(1),
  search: z.string().min(1).optional(),
  searches: z.array(z.string().min(1)).optional(),
  reason: z.string().optional(),
  mood: z.string().optional()
});

export type DjDecision = z.infer<typeof responseSchema>;

const aiApiKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY;
const aiBaseURL =
  process.env.DEEPSEEK_BASE_URL ||
  process.env.OPENAI_BASE_URL ||
  (process.env.DEEPSEEK_API_KEY ? "https://api.deepseek.com" : undefined);
const usesDeepSeek = Boolean(
  process.env.DEEPSEEK_API_KEY ||
    process.env.DEEPSEEK_BASE_URL ||
    process.env.OPENAI_BASE_URL?.includes("deepseek")
);
const aiModel =
  process.env.DEEPSEEK_MODEL ||
  (usesDeepSeek ? "deepseek-chat" : process.env.OPENAI_MODEL || "gpt-4.1-mini");

const openai = aiApiKey
  ? new OpenAI({ apiKey: aiApiKey, baseURL: aiBaseURL })
  : null;

export async function decideNextMove(input: string, state: AppState): Promise<DjDecision> {
  if (!openai) {
    return fallbackDecision(input, state.player.currentTrack ?? fallbackQueue()[0]);
  }

  const recent = state.messages
    .slice(-8)
    .map((message) => `${message.role}: ${message.text}`)
    .join("\n");

  try {
    const completion = await openai.chat.completions.create({
      model: aiModel,
      response_format: { type: "json_object" },
      max_tokens: 500,
      messages: [
        {
          role: "system",
          content:
            "You are SoundCopilot, a concise personal DJ. Return valid JSON only, shaped like {\"say\":\"...\",\"searches\":[\"song artist\"],\"reason\":\"...\",\"mood\":\"...\"}. For song recommendations, put each recommended song as a short query in searches, including the song and artist when possible. Return up to 5 searches. search is still accepted for a single recommendation."
        },
        {
          role: "user",
          content: JSON.stringify({
            userInput: input,
            nowPlaying: state.player.currentTrack,
            tasteTags: state.tasteTags,
            recent
          })
        }
      ]
    });

    const raw = completion.choices[0]?.message.content;
    if (!raw) {
      throw new Error("AI provider returned empty content.");
    }
    return responseSchema.parse(JSON.parse(raw));
  } catch (error) {
    console.warn(
      "AI provider failed, falling back to deterministic DJ mode:",
      error instanceof Error ? error.message : error
    );
    return fallbackDecision(input, state.player.currentTrack ?? fallbackQueue()[0]);
  }
}

function fallbackDecision(input: string, current: Track): DjDecision {
  const lower = input.toLowerCase();
  const search = lower.includes("rain") || input.includes("雨")
    ? "Fade Into You Mazzy Star"
    : lower.includes("night") || input.includes("晚上")
      ? "Dreams Fleetwood Mac"
      : "If Bread";
  const wantsSeveral = /\b[2-9]\b/.test(input) || /[两二三四五六七八九十]\s*首/.test(input);
  const searches = wantsSeveral
    ? [
        "成都 赵雷",
        "南方姑娘 赵雷",
        "画 赵雷",
        "理想 赵雷",
        "少年锦时 赵雷"
      ]
    : [search];

  return {
    say: wantsSeveral
      ? `赵雷的歌很有故事感，推荐这 5 首给你：1.《成都》、2.《南方姑娘》、3.《画》、4.《理想》、5.《少年锦时》。`
      : `I heard the scene. I will keep it human and unhurried, then move from ${current.title} into something that fits: ${search}.`,
    search: searches[0],
    searches,
    reason: "Fallback DJ mode is active because the AI provider is not configured or did not return a valid response.",
    mood: "late-night"
  };
}
