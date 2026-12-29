# NEXORA AI — The AI Action Engine

NEXORA AI is an AI action platform. This project contains its backend foundation; the frontend and website builder are maintained separately in HCODX.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server
- `pnpm --filter @workspace/api-server run typecheck` — check the API server's TypeScript
- `pnpm --filter @workspace/api-server run test` — test API routes and project ownership
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Copy `artifacts/api-server/.env.example` to `.env` for local settings. Never commit `.env`.
- Use Replit Secrets for hosted Supabase settings. Apply `supabase/migrations/*.sql` to the Supabase project SQL Editor.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- Database: Supabase Auth and PostgreSQL through Supabase's authenticated API, with RLS
- Validation: Zod, `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (ESM bundle)

## Where things live

- `artifacts/api-server/src/routes/` — backend endpoints
- `artifacts/api-server/src/lib/` — server configuration and provider calls
- `artifacts/api-server/README.md` — beginner setup and endpoint examples
- `lib/api-spec/openapi.yaml` — API contract source of truth
- `supabase/migrations/` — Supabase schema and Row Level Security policies

## Architecture decisions

- AI provider credentials are read by the backend only; the assistant remains unavailable until a real provider is configured.
- The assistant adapter uses an OpenAI-compatible Chat Completions endpoint and makes no response up when configuration is missing.
- Supabase requests use a server-held anon/publishable key plus each user's verified access token; no service-role key is used.
- The server filters every project query by the authenticated user ID, and PostgreSQL RLS independently enforces ownership.

## Product

- Provides the backend base for NEXORA AI: health checks, assistant messaging, Supabase Auth, and user-owned saved projects. The HCODX frontend remains separate.

## User preferences

- Keep the HCODX frontend separate; do not recreate or replace it here.
- Do not claim AI features work until a real provider is connected.

## Gotchas

- The assistant returns HTTP 503 with `AI_PROVIDER_NOT_CONFIGURED` until all provider settings are configured on the server.
- When using the assistant from a different website origin, set `CORS_ORIGINS` to that exact origin.
- Account and project endpoints return HTTP 503 with `SUPABASE_NOT_CONFIGURED` until `SUPABASE_URL` and `SUPABASE_ANON_KEY` (or `SUPABASE_PUBLISHABLE_KEY`) are set.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
