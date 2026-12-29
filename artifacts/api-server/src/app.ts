import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import router from "./routes";
import { allowedCorsOrigins } from "./lib/config";
import {
  AssistantNotConfiguredError,
  AssistantProviderError,
  AssistantTimeoutError,
} from "./lib/assistant";
import {
  SupabaseApiError,
  SupabaseNotConfiguredError,
  SupabaseUnauthorizedError,
  SupabaseUnavailableError,
  RequestValidationError,
} from "./lib/supabase";
import { logger } from "./lib/logger";

const app: Express = express();
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? "1");

if (
  !Number.isInteger(trustProxyHops) ||
  trustProxyHops < 0 ||
  trustProxyHops > 10
) {
  throw new Error("TRUST_PROXY_HOPS must be an integer between 0 and 10.");
}

app.set("trust proxy", trustProxyHops);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(helmet());
app.use(
  cors({
    origin: allowedCorsOrigins.length > 0 ? allowedCorsOrigins : false,
  }),
);
app.use(express.json({ limit: "12mb" }));
app.use(express.urlencoded({ extended: true, limit: "64kb" }));

app.use("/api", router);

app.use((_req, res) => {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "The requested endpoint does not exist.",
    },
  });
});

app.use(
  (
    error: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof AssistantNotConfiguredError) {
      res.status(503).json({
        error: {
          code: "AI_PROVIDER_NOT_CONFIGURED",
          message:
            "The assistant is unavailable until a real AI provider is configured on the server.",
        },
      });
      return;
    }

    if (error instanceof AssistantTimeoutError) {
      res.status(504).json({
        error: {
          code: "AI_PROVIDER_TIMEOUT",
          message: "The AI provider did not respond in time. Please try again.",
        },
      });
      return;
    }

    if (error instanceof AssistantProviderError) {
      req.log.warn(
        { providerStatusCode: error.providerStatusCode },
        "AI provider request failed",
      );
      res.status(502).json({
        error: {
          code: "AI_PROVIDER_ERROR",
          message: "The AI provider could not complete the request.",
        },
      });
      return;
    }

    if (error instanceof SupabaseNotConfiguredError) {
      res.status(503).json({
        error: {
          code: "SUPABASE_NOT_CONFIGURED",
          message:
            "Account and project features are unavailable until Supabase is configured on the server.",
        },
      });
      return;
    }

    if (error instanceof RequestValidationError) {
      res.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
        },
      });
      return;
    }

    if (error instanceof SupabaseUnauthorizedError) {
      res.status(401).json({
        error: {
          code: "INVALID_ACCESS_TOKEN",
          message: "Your sign-in session is invalid or expired.",
        },
      });
      return;
    }

    if (error instanceof SupabaseUnavailableError) {
      req.log.warn({ err: error }, "Supabase request failed");
      res.status(502).json({
        error: {
          code: "SUPABASE_UNAVAILABLE",
          message: "The account service is temporarily unavailable.",
        },
      });
      return;
    }

    if (error instanceof SupabaseApiError) {
      req.log.warn(
        { providerStatusCode: error.status },
        "Supabase returned an API error",
      );
      res.status(502).json({
        error: {
          code: "SUPABASE_API_ERROR",
          message: "The account service could not complete the request.",
        },
      });
      return;
    }

    const status =
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      typeof error.status === "number"
        ? error.status
        : 500;

    if (status === 400 || status === 413) {
      res.status(status).json({
        error: {
          code: status === 413 ? "REQUEST_TOO_LARGE" : "INVALID_REQUEST",
          message:
            status === 413
              ? "The request body is too large."
              : "The request body must contain valid JSON.",
        },
      });
      return;
    }

    logger.error({ err: error }, "Unhandled API error");
    res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected server error occurred.",
      },
    });
  },
);

export default app;
