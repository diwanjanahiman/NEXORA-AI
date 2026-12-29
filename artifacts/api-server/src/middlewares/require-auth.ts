import type { RequestHandler } from "express";
import {
  getAuthenticatedSupabaseUser,
  SupabaseUnauthorizedError,
} from "../lib/supabase";

export interface AuthLocals {
  accessToken: string;
  user: {
    id: string;
    email?: string;
  };
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const authorization = req.get("authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  const accessToken = match?.[1];

  if (!accessToken || accessToken.length > 8192) {
    res.status(401).json({
      error: {
        code: "AUTHENTICATION_REQUIRED",
        message: "Sign in to access this resource.",
      },
    });
    return;
  }

  try {
    const user = await getAuthenticatedSupabaseUser(accessToken);
    res.locals.accessToken = accessToken;
    res.locals.user = user;
    next();
  } catch (error) {
    if (error instanceof SupabaseUnauthorizedError) {
      res.status(401).json({
        error: {
          code: "INVALID_ACCESS_TOKEN",
          message: "Your sign-in session is invalid or expired.",
        },
      });
      return;
    }

    next(error);
  }
};
