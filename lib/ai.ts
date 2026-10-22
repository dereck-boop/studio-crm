import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * AI writing help for posts (hooks, captions, hashtags, short video scripts) and new post ideas.
 * Needs ANTHROPIC_API_KEY. Uses the server-side fallback so a declined request is retried on
 * another model instead of failing.
 */
export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const MODEL = "claude-opus-5-5";

type Schema = Record<string, unknown>;

async function ask<T>(system: string, prompt: string, schema: Schema): Promise<T> {
  if (!aiConfigured()) throw new Error("AI writing isn't set up: add ANTHROPIC_API_KEY in Vercel (see README).");
  const client = new Anthropic();
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      system,
      messages: [{ role: "user", content: prompt }],
    });
    if (res.stop_reason === "refusal") throw new Error("The AI declined to write this one. Try rewording the idea.");
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return JSON.parse(text) as T;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("The ANTHROPIC_API_KEY was rejected. Check it in Vercel.");
    if (e instanceof Anthropic.RateLimitError) throw new Error("The AI is busy right now. Try again in a minute.");
    if (e instanceof Anthropic.APIError) throw new Error(`AI request failed (${e.status ?? "network"}).`);
    throw e;
  }
}

const str = { type: "string" };
const strings = { type: "array", items: str };
const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

function systemPrompt(studio: { name: string; brandVoice: string | null }, bookingUrl: string) {
  return [
    `You write social media content for ${studio.name}, a recording studio and music production business.`,
    "The goal of every post is to turn followers into paying clients: artists who book sessions, mixing or mastering.",
    "Write like a working engineer talking to musicians: plain, specific, confident, no hype words, no emoji walls.",
    `The booking link is ${bookingUrl}. Captions end with a short, natural call to action pointing to the link in bio or this link.`,
    studio.brandVoice ? `How the studio describes itself and its voice:\n${studio.brandVoice}` : "",
  ].filter(Boolean).join("\n\n");
}

export type Draft = { hooks: string[]; caption: string; hashtags: string; script: string };

/** Three opening hooks, a caption, hashtags and a short shot-by-shot script for one post idea. */
export function draftPost(studio: { name: string; brandVoice: string | null }, bookingUrl: string, idea: { title: string; pillar?: string | null; format?: string | null; platforms: string[]; notes?: string | null; context?: string | null }) {
  const prompt = [
    `Post idea: ${idea.title}`,
    idea.pillar && `Theme: ${idea.pillar}`,
    idea.format && `Format: ${idea.format}`,
    idea.platforms.length && `Platforms: ${idea.platforms.join(", ")}`,
    idea.context && `Real details to use (from the studio's records):\n${idea.context}`,
    idea.notes && `Notes from the studio:\n${idea.notes}`,
    "Write: three different opening hooks (the first line or first 2 seconds, under 12 words each), one caption (under 120 words), 8 to 15 relevant hashtags as one line, and a short script for a 15 to 45 second video (numbered shots with what's on screen and any on-screen text). Only use facts given here; don't invent client names or numbers.",
  ].filter(Boolean).join("\n\n");
  return ask<Draft>(systemPrompt(studio, bookingUrl), prompt, obj({ hooks: strings, caption: str, hashtags: str, script: str }));
}

export type Idea = { title: string; pillar: string; format: string; why: string };

/** Fresh post ideas from the studio's recent work, spread across its themes. */
export function suggestIdeas(studio: { name: string; brandVoice: string | null }, bookingUrl: string, pillars: string[], recentWork: string, converting: string) {
  const prompt = [
    `The studio's content themes: ${pillars.join(", ")}.`,
    recentWork && `Recent work in the studio (use these for specific, real ideas):\n${recentWork}`,
    converting && `What has brought in booking requests so far:\n${converting}`,
    "Suggest 8 post ideas that would make an artist want to book. Mix the themes. Each has a short title, the theme it fits (one of the themes above), a format (Reel, Carousel, Photo, Story, TikTok, Short or Video) and one sentence on why it converts.",
  ].filter(Boolean).join("\n\n");
  return ask<{ ideas: Idea[] }>(systemPrompt(studio, bookingUrl), prompt, obj({ ideas: { type: "array", items: obj({ title: str, pillar: str, format: str, why: str }) } })).then((r) => r.ideas);
}

/** A newsletter draft (subject and plain-text body) from a short brief. */
export function draftNewsletter(studio: { name: string; brandVoice: string | null }, bookingUrl: string, brief: string) {
  const prompt = `Write a short email newsletter to past clients and fans of the studio. Brief: ${brief}\n\nPlain text, under 200 words, friendly and specific, ending with the booking link. Don't add a sign-off name; the studio's sign-off is added after.`;
  return ask<{ subject: string; body: string }>(systemPrompt(studio, bookingUrl), prompt, obj({ subject: str, body: str }));
}
