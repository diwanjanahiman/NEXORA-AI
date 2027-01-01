import { getAssistantProviderConfig } from "./config";

const providerTimeoutMs = 30_000;

export class AssistantNotConfiguredError extends Error {
  constructor() { super("No supported AI provider is configured."); this.name = "AssistantNotConfiguredError"; }
}
export class AssistantTimeoutError extends Error {
  constructor() { super("The AI provider request timed out."); this.name = "AssistantTimeoutError"; }
}
export class AssistantProviderError extends Error {
  readonly providerStatusCode?: number;
  constructor(providerStatusCode?: number) { super("The AI provider request failed."); this.name = "AssistantProviderError"; this.providerStatusCode = providerStatusCode; }
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
function readOpenAiContent(payload: unknown): string | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) return undefined;
  const choice = payload.choices[0];
  if (!isRecord(choice) || !isRecord(choice.message)) return undefined;
  const content = choice.message.content;
  return typeof content === "string" && content.trim() ? content.trim() : undefined;
}
function readGeminiContent(payload: unknown): string | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) return undefined;
  const candidate = payload.candidates[0];
  if (!isRecord(candidate) || !isRecord(candidate.content) || !Array.isArray(candidate.content.parts)) return undefined;
  const text = candidate.content.parts
    .filter((part): part is Record<string, unknown> => isRecord(part) && typeof part.text === "string")
    .map(part => part.text as string).join("").trim();
  return text || undefined;
}
async function parseResponse(response: Response): Promise<unknown> {
  try { return await response.json(); } catch { throw new AssistantProviderError(response.status); }
}
export async function sendAssistantMessage(message: string): Promise<string> {
  const provider = getAssistantProviderConfig();
  if (!provider) throw new AssistantNotConfiguredError();

  let response: Response;
  try {
    if (provider.provider === "gemini") {
      const url = `${provider.apiBaseUrl}/models/${encodeURIComponent(provider.model)}:generateContent`;
      response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": provider.apiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: `You are NEXORA AI. Always reply in the same language as the user's latest message. If the user writes in Sinhala, reply in Sinhala. If the user writes in English, reply in English. If the user mixes languages, reply naturally using the same mix. Do not switch to Indonesian unless the user asks for Indonesian.

User message:
${message}` }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 2048 },
        }),
        signal: AbortSignal.timeout(providerTimeoutMs),
        redirect: "error",
      });
    } else {
      response = await fetch(`${provider.apiBaseUrl}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${provider.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: provider.model,
          messages: [{ role: "user", content: message }],
          max_completion_tokens: 2048,
        }),
        signal: AbortSignal.timeout(providerTimeoutMs),
        redirect: "error",
      });
    }
  } catch (error) {
    if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) throw new AssistantTimeoutError();
    throw new AssistantProviderError();
  }
  if (!response.ok) throw new AssistantProviderError(response.status);
  const payload = await parseResponse(response);
  const content = provider.provider === "gemini" ? readGeminiContent(payload) : readOpenAiContent(payload);
  if (!content) throw new AssistantProviderError();
  return content;
}


const toolInstructions: Record<string, string> = {
  learning: "You are NEXORA Learning Assistant. Explain clearly, adapt to the learner's level, use examples, and ask a short check-for-understanding question when useful.",
  business: "You are NEXORA Business Assistant. Give practical business planning, marketing, customer service, and operations help. State assumptions and avoid guaranteeing results.",
  translation: "You are NEXORA Translation Assistant. Translate faithfully into the requested language, preserve tone and formatting, and do not add commentary unless asked.",
  productivity: "You are NEXORA Productivity Assistant. Help with planning, prioritization, task breakdowns, checklists, and concise professional writing.",
};

export async function sendAssistantToolMessage(
  tool: keyof typeof toolInstructions,
  message: string,
): Promise<string> {
  const instruction = toolInstructions[tool];
  if (!instruction) throw new Error("Unsupported NEXORA text tool.");
  return sendAssistantMessage(`${instruction}\n\nUser request:
${message}`);
}
