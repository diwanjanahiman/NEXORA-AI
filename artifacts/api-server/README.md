# NEXORA AI backend

This is the backend for NEXORA AI. The HCODX website builder and frontend are
separate and are not changed by this project.

## Start the backend

1. From the project root, copy the sample settings:

   ```sh
   cp artifacts/api-server/.env.example .env
   ```

2. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `.env` for local use, or add
   them as Replit environment settings. The key may be named the Supabase
   anon/public key or publishable key. Keep it on the server. Do not use a
   `service_role` or secret key.
3. Run the database migration in your Supabase project's SQL Editor. Copy the
   contents of `supabase/migrations/20261109000100_create_projects.sql` into a
   new query and run it.
4. Start the API:

   ```sh
   pnpm --filter @workspace/api-server run dev
   ```

The Replit workflow supplies `PORT` automatically.

## API endpoints

All endpoints use the `/api` prefix.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Check the API |
| `POST` | `/api/v1/auth/signup` | Create an account |
| `POST` | `/api/v1/auth/signin` | Sign in |
| `POST` | `/api/v1/auth/refresh` | Refresh a session |
| `POST` | `/api/v1/auth/signout` | Sign out the current session |
| `GET` | `/api/v1/projects` | List the signed-in user's projects |
| `POST` | `/api/v1/projects` | Create a project |
| `GET` | `/api/v1/projects/:id` | Read one owned project |
| `PATCH` | `/api/v1/projects/:id` | Update one owned project |
| `DELETE` | `/api/v1/projects/:id` | Delete one owned project |

Sign-up example:

```sh
curl -i -X POST http://localhost:80/api/v1/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"choose-a-long-password"}'
```

Project creation example (replace the access token with the one returned by
sign-in or sign-up):

```sh
curl -i -X POST http://localhost:80/api/v1/projects \
  -H 'Authorization: Bearer YOUR_ACCESS_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{"name":"My first project","data":{"pages":[]}}'
```

The backend validates each access token with Supabase Auth before project
requests. It supplies the verified user ID itself, includes the owner filter in
every project query, and the migration enables Supabase Row Level Security
(RLS). Projects owned by another user return `404`, not their contents.

Session tokens are returned only to the account that signed in. The frontend
should send the access token as `Authorization: Bearer ...`, refresh it using
`/api/v1/auth/refresh` when needed, and discard its local session after
`/api/v1/auth/signout`. Supabase email-confirmation settings can mean sign-up
returns a user with `session: null`; that user must confirm their email and sign
in.

## Configuration and security

- `SUPABASE_URL`: Supabase project URL (the backend normalizes it to the host root).
- `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY`: project anon/public key.
- The backend does not use or need a Supabase service-role/secret key.
- `CORS_ORIGINS`: exact website origins, comma-separated. Add the HCODX
  frontend's origin before browser requests are made from it.
- Keep `AI_ASSISTANT_ENABLED=false` unless paid AI usage is intentionally
  enabled. These account/project routes do not call an AI provider.

If Supabase settings are missing, account and project routes return
`SUPABASE_NOT_CONFIGURED`; they do not use substitute credentials or data.

## Tests

```sh
pnpm --filter @workspace/api-server run test
pnpm run typecheck
```

The automated ownership test uses a local Supabase-compatible mock and checks
that user B cannot read, update, or delete user A's project. It also checks the
migration's RLS rules. This does not replace an end-to-end test against your
Supabase project; that requires configuring Supabase and applying the migration.
