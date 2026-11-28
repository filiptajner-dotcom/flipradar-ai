/**
 * Minimal, dependency-free Anthropic Messages API client (server-only).
 * Structured outputs use a forced tool call + zod validation.
 */
import type { z } from "zod";

const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; data: string } };

export interface Message {
  role: "user" | "assistant";
  content: string | ContentBlock[];
}

export class AiUnavailableError extends Error {
  constructor(msg = "AI is not configured. Set ANTHROPIC_API_KEY to enable this feature.") {
    super(msg);
  }
}
export class AiValidationError extends Error {
  constructor(public issues: unknown) {
    super("AI response failed schema validation");
  }
}

function assertServer() {
  if (typeof window !== "undefined") throw new Error("AI client must only run on the server");
}

async function post(body: Record<string, unknown>, signal?: AbortSignal) {
  assertServer();
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new AiUnavailableError();
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": API_VERSION },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw Object.assign(new Error(`Anthropic API error ${res.status}: ${text.slice(0, 300)}`), { status: res.status });
  }
  return res.json() as Promise<{ content: { type: string; text?: string; name?: string; input?: unknown }[]; usage?: { input_tokens: number; output_tokens: number }; model: string }>;
}

export const defaultModel = () => process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5";
export const visionModel = () => process.env.ANTHROPIC_VISION_MODEL ?? defaultModel();

export async function complete(opts: { system: string; messages: Message[]; maxTokens?: number; model?: string; temperature?: number; signal?: AbortSignal }): Promise<string> {
  const r = await post({ model: opts.model ?? defaultModel(), max_tokens: opts.maxTokens ?? 1200, temperature: opts.temperature ?? 0.3, system: opts.system, messages: opts.messages }, opts.signal);
  return r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
}

/** Force a single tool call and validate its input with zod. Retries once on invalid output. */
export async function structured<T>(opts: { system: string; messages: Message[]; toolName: string; toolDescription: string; jsonSchema: object; schema: z.ZodType<T, z.ZodTypeDef, unknown>; maxTokens?: number; model?: string; signal?: AbortSignal }): Promise<{ data: T; model: string }> {
  let messages = opts.messages;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await post(
      {
        model: opts.model ?? defaultModel(),
        max_tokens: opts.maxTokens ?? 1500,
        temperature: 0,
        system: opts.system,
        messages,
        tools: [{ name: opts.toolName, description: opts.toolDescription, input_schema: opts.jsonSchema }],
        tool_choice: { type: "tool", name: opts.toolName },
      },
      opts.signal,
    );
    const call = r.content.find((c) => c.type === "tool_use" && c.name === opts.toolName);
    const parsed = opts.schema.safeParse(call?.input);
    if (parsed.success) return { data: parsed.data, model: r.model };
    if (attempt === 1) throw new AiValidationError(parsed.error.issues);
    messages = [...messages, { role: "user", content: `Your previous output was invalid: ${JSON.stringify(parsed.error.issues).slice(0, 800)}. Call ${opts.toolName} again with valid input.` }];
  }
  throw new AiValidationError("unreachable");
}
