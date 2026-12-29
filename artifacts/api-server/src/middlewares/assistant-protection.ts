import type { RequestHandler } from "express";
import { allowedCorsOrigins, isAssistantOriginAllowed } from "../lib/config";

const minuteMs = 60_000;
const dayMs = 24 * 60 * minuteMs;
const requestsPerMinute = 10;
const requestsPerDay = 100;
const maxTrackedClients = 10_000;

interface ClientUsage {
  minuteStartedAt: number;
  minuteRequests: number;
  dayStartedAt: number;
  dayRequests: number;
}

interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
}

const clientUsage = new Map<string, ClientUsage>();

function recordRequest(clientId: string, now: number): RateLimitResult {
  let usage = clientUsage.get(clientId);

  if (!usage) {
    if (clientUsage.size >= maxTrackedClients) {
      for (const [trackedClientId, trackedUsage] of clientUsage) {
        if (now - trackedUsage.dayStartedAt >= dayMs) {
          clientUsage.delete(trackedClientId);
        }
      }

      if (clientUsage.size >= maxTrackedClients) {
        return { allowed: false, retryAfterSeconds: 60 };
      }
    }

    usage = {
      minuteStartedAt: now,
      minuteRequests: 0,
      dayStartedAt: now,
      dayRequests: 0,
    };
    clientUsage.set(clientId, usage);
  }

  if (now - usage.minuteStartedAt >= minuteMs) {
    usage.minuteStartedAt = now;
    usage.minuteRequests = 0;
  }
  if (now - usage.dayStartedAt >= dayMs) {
    usage.dayStartedAt = now;
    usage.dayRequests = 0;
  }

  const minuteRemainingMs = minuteMs - (now - usage.minuteStartedAt);
  const dayRemainingMs = dayMs - (now - usage.dayStartedAt);
  if (usage.minuteRequests >= requestsPerMinute) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(minuteRemainingMs / 1000)),
    };
  }
  if (usage.dayRequests >= requestsPerDay) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(dayRemainingMs / 1000)),
    };
  }

  usage.minuteRequests += 1;
  usage.dayRequests += 1;
  return { allowed: true };
}

export const protectAssistantRoute: RequestHandler = (req, res, next) => {
  if (allowedCorsOrigins.length === 0) {
    res.status(503).json({
      error: {
        code: "ASSISTANT_ACCESS_NOT_CONFIGURED",
        message:
          "The assistant is unavailable until allowed website origins are configured.",
      },
    });
    return;
  }

  if (!isAssistantOriginAllowed(req.get("origin"))) {
    res.status(403).json({
      error: {
        code: "ASSISTANT_ORIGIN_FORBIDDEN",
        message: "This website is not allowed to use the assistant.",
      },
    });
    return;
  }

  const clientId = req.ip || req.socket.remoteAddress || "unknown";
  const limit = recordRequest(clientId, Date.now());
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds ?? 60));
    res.status(429).json({
      error: {
        code: "ASSISTANT_RATE_LIMITED",
        message: "Assistant usage limit reached. Please try again later.",
      },
    });
    return;
  }

  next();
};
