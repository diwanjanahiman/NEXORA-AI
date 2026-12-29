export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export interface SupabaseUser {
  id: string;
  email?: string;
}

export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super("Supabase is not configured.");
    this.name = "SupabaseNotConfiguredError";
  }
}

export class SupabaseApiError extends Error {
  constructor(public readonly status: number) {
    super("Supabase returned an unsuccessful response.");
    this.name = "SupabaseApiError";
  }
}

export class SupabaseUnavailableError extends Error {
  constructor() {
    super("Supabase could not be reached.");
    this.name = "SupabaseUnavailableError";
  }
}

export class SupabaseUnauthorizedError extends Error {
  constructor() {
    super("The Supabase access token is invalid or expired.");
    this.name = "SupabaseUnauthorizedError";
  }
}

export class RequestValidationError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "RequestValidationError";
  }
}

function isServiceRoleKey(value: string): boolean {
  if (value.startsWith("sb_secret_")) {
    return true;
  }

  const jwtPayload = value.split(".")[1];
  if (!jwtPayload) {
    return false;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(jwtPayload, "base64url").toString("utf8"),
    ) as { role?: unknown };
    return payload.role === "service_role";
  } catch {
    return false;
  }
}

export function getSupabaseConfig(): SupabaseConfig {
  const configuredUrl = process.env.SUPABASE_URL?.trim();
  const anonKey =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!configuredUrl || !anonKey || isServiceRoleKey(anonKey)) {
    throw new SupabaseNotConfiguredError();
  }

  try {
    const parsedUrl = new URL(configuredUrl);
    const isLocalDevelopmentUrl =
      process.env.NODE_ENV !== "production" &&
      parsedUrl.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(parsedUrl.hostname);

    if (
      (parsedUrl.protocol !== "https:" && !isLocalDevelopmentUrl) ||
      parsedUrl.username ||
      parsedUrl.password ||
      parsedUrl.search ||
      parsedUrl.hash
    ) {
      throw new SupabaseNotConfiguredError();
    }

    return {
      // Supabase Auth and PostgREST endpoints are rooted at the project origin.
      // This also handles a value copied with an extra /rest/v1 or /auth/v1 path.
      url: parsedUrl.origin,
      anonKey,
    };
  } catch (error) {
    if (error instanceof SupabaseNotConfiguredError) {
      throw error;
    }
    throw new SupabaseNotConfiguredError();
  }
}

export interface SupabaseRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  accessToken?: string;
  body?: unknown;
  prefer?: string;
}

export async function requestSupabase<T>(
  path: string,
  options: SupabaseRequestOptions = {},
): Promise<T> {
  const config = getSupabaseConfig();
  const headers = new Headers({
    apikey: config.anonKey,
    accept: "application/json",
  });

  if (options.accessToken) {
    headers.set("authorization", `Bearer ${options.accessToken}`);
  }
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  if (options.prefer) {
    headers.set("prefer", options.prefer);
  }

  let response: Response;
  try {
    response = await fetch(`${config.url}${path}`, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
  } catch {
    throw new SupabaseUnavailableError();
  }

  if (!response.ok) {
    throw new SupabaseApiError(response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new SupabaseUnavailableError();
  }
}

export async function getAuthenticatedSupabaseUser(
  accessToken: string,
): Promise<SupabaseUser> {
  let user: SupabaseUser;
  try {
    user = await requestSupabase<SupabaseUser>("/auth/v1/user", {
      accessToken,
    });
  } catch (error) {
    if (
      error instanceof SupabaseApiError &&
      (error.status === 401 || error.status === 403)
    ) {
      throw new SupabaseUnauthorizedError();
    }
    throw error;
  }

  if (!user || typeof user.id !== "string" || user.id.length === 0) {
    throw new SupabaseUnauthorizedError();
  }

  return {
    id: user.id,
    ...(typeof user.email === "string" ? { email: user.email } : {}),
  };
}
