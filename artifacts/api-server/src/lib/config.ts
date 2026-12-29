export interface AssistantProviderConfig {
  provider: "gemini" | "openai-compatible";
  apiBaseUrl: string;
  apiKey: string;
  model: string;
}

export const allowedCorsOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export function isAssistantOriginAllowed(origin: string | undefined): boolean {
  return Boolean(
    origin && origin !== "*" && allowedCorsOrigins.includes(origin),
  );
}

export function isAssistantEnabled(): boolean {
  return process.env.AI_ASSISTANT_ENABLED?.trim().toLowerCase() === "true";
}

export function getAssistantProviderConfig():
  AssistantProviderConfig | undefined {
  const provider = process.env.AI_PROVIDER?.trim().toLowerCase();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  const genericKey = process.env.AI_API_KEY?.trim();
  const configuredBaseUrl = process.env.AI_API_BASE_URL?.trim();

  if (provider === "gemini" || (!provider && geminiKey)) {
    if (!geminiKey) return undefined;
    return {
      provider: "gemini",
      apiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
      apiKey: geminiKey,
      model: process.env.AI_MODEL?.trim() || "gemini-2.5-flash",
    };
  }

  const resolvedProvider = provider || (openAiKey ? "openai-compatible" : undefined);
  const apiBaseUrl =
    configuredBaseUrl || (openAiKey ? "https://api.openai.com/v1" : undefined);
  const apiKey = genericKey || openAiKey;
  const model =
    process.env.AI_MODEL?.trim() ||
    (openAiKey && !configuredBaseUrl ? "gpt-5.4" : undefined);

  if (resolvedProvider !== "openai-compatible" || !apiBaseUrl || !apiKey || !model) {
    return undefined;
  }

  try {
    const url = new URL(apiBaseUrl);
    const isLocalDevelopmentUrl =
      process.env.NODE_ENV !== "production" &&
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);

    if (
      (url.protocol !== "https:" && !isLocalDevelopmentUrl) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) return undefined;

    return {
      provider: "openai-compatible",
      apiBaseUrl: apiBaseUrl.replace(/\\/+$/, ""),
      apiKey,
      model,
    };
  } catch {
    return undefined;
  }
}
