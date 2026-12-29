import { Router, type IRouter } from "express";
import {
  RequestValidationError,
  requestSupabase,
  SupabaseApiError,
  type SupabaseUser,
} from "../lib/supabase";
import { requireAuth, type AuthLocals } from "../middlewares/require-auth";

const router: IRouter = Router();

interface SupabaseSessionResponse {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  expires_at?: unknown;
  token_type?: unknown;
  user?: unknown;
  session?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateCredentials(body: unknown, isSignUp: boolean) {
  if (!isRecord(body)) {
    throw new RequestValidationError(
      400,
      "INVALID_CREDENTIALS",
      "Provide an email address and password.",
    );
  }

  const email = body.email;
  const password = body.password;
  const validEmail =
    typeof email === "string" &&
    email.length <= 320 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const validPassword =
    typeof password === "string" &&
    password.length >= (isSignUp ? 8 : 1) &&
    password.length <= 256;

  if (!validEmail || !validPassword) {
    throw new RequestValidationError(
      400,
      "INVALID_CREDENTIALS",
      isSignUp
        ? "Enter a valid email and a password of at least 8 characters."
        : "Enter a valid email and password.",
    );
  }

  return { email, password };
}

function serializeUser(value: unknown): SupabaseUser {
  if (!isRecord(value) || typeof value.id !== "string") {
    throw new Error("Supabase returned an invalid user response.");
  }

  return {
    id: value.id,
    ...(typeof value.email === "string" ? { email: value.email } : {}),
  };
}

function serializeSession(response: SupabaseSessionResponse) {
  const session = isRecord(response.session)
    ? response.session
    : response;

  if (typeof session.access_token !== "string") {
    return null;
  }

  if (
    typeof session.refresh_token !== "string" ||
    typeof session.expires_in !== "number"
  ) {
    throw new Error("Supabase returned an incomplete session.");
  }

  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: session.expires_in,
    ...(typeof session.expires_at === "number"
      ? { expires_at: session.expires_at }
      : {}),
    token_type:
      typeof session.token_type === "string" ? session.token_type : "bearer",
  };
}

function authFailure(
  res: import("express").Response,
  status: number,
  message: string,
) {
  res.status(status).json({
    error: {
      code: status === 401 ? "INVALID_CREDENTIALS" : "SIGN_UP_FAILED",
      message,
    },
  });
}

function isClientAuthError(error: unknown): boolean {
  return (
    error instanceof SupabaseApiError &&
    error.status >= 400 &&
    error.status < 500
  );
}

router.post("/v1/auth/signup", async (req, res, next) => {
  try {
    const credentials = validateCredentials(req.body, true);
    const response = await requestSupabase<SupabaseSessionResponse>(
      "/auth/v1/signup",
      {
        method: "POST",
        body: credentials,
      },
    );

    res.status(201).json({
      user: serializeUser(response.user),
      session: serializeSession(response),
      ...(response.session === null
        ? {
            message:
              "Account created. Check your email to confirm it before signing in.",
          }
        : {}),
    });
  } catch (error) {
    if (isClientAuthError(error)) {
      authFailure(
        res,
        400,
        "Could not create the account. Check the details and try again.",
      );
      return;
    }
    next(error);
  }
});

router.post("/v1/auth/signin", async (req, res, next) => {
  try {
    const credentials = validateCredentials(req.body, false);
    const response = await requestSupabase<SupabaseSessionResponse>(
      "/auth/v1/token?grant_type=password",
      {
        method: "POST",
        body: credentials,
      },
    );

    res.json({
      user: serializeUser(response.user),
      session: serializeSession(response),
    });
  } catch (error) {
    if (isClientAuthError(error)) {
      authFailure(res, 401, "The email or password is incorrect.");
      return;
    }
    next(error);
  }
});

router.post("/v1/auth/refresh", async (req, res, next) => {
  const refreshToken = isRecord(req.body) ? req.body.refresh_token : undefined;
  if (typeof refreshToken !== "string" || refreshToken.length > 8192) {
    res.status(400).json({
      error: {
        code: "INVALID_REFRESH_TOKEN",
        message: "Provide a valid refresh token.",
      },
    });
    return;
  }

  try {
    const response = await requestSupabase<SupabaseSessionResponse>(
      "/auth/v1/token?grant_type=refresh_token",
      {
        method: "POST",
        body: { refresh_token: refreshToken },
      },
    );

    res.json({
      user: serializeUser(response.user),
      session: serializeSession(response),
    });
  } catch (error) {
    if (isClientAuthError(error)) {
      res.status(401).json({
        error: {
          code: "INVALID_REFRESH_TOKEN",
          message: "Your sign-in session has expired. Sign in again.",
        },
      });
      return;
    }
    next(error);
  }
});

router.post("/v1/auth/signout", requireAuth, async (_req, res, next) => {
  const { accessToken } = res.locals as AuthLocals;

  try {
    await requestSupabase<void>("/auth/v1/logout?scope=local", {
      method: "POST",
      accessToken,
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
