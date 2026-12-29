# NEXORA AI — Setup & integration notes

This package preserves the supplied NEXORA project and its Website Builder. It adds a server-side Google Gemini provider option to the existing assistant API. It does **not** include API keys, paid credentials, or a hosted deployment.

## Enable Gemini safely

1. Deploy/run the `artifacts/api-server` backend.
2. In the hosting provider's server-side Secrets/Environment settings, set:
   - `AI_ASSISTANT_ENABLED=true`
   - `AI_PROVIDER=gemini`
   - `GEMINI_API_KEY` = your own Google AI Studio key
   - `AI_MODEL=gemini-2.5-flash` (change only if that model is available to your account)
   - `CORS_ORIGINS` = exact origin of the deployed NEXORA frontend, with no trailing slash.
3. Never paste the key into `NEXORA-backup.html`, browser JavaScript, a public repository, or this chat.
4. Restart/redeploy the backend after changing secrets.
5. Test `POST /api/v1/assistant/message` from the deployed frontend. The API server's existing request validation, origin check, and rate limit remain in place.

The browser UI currently uses a local acknowledgement for Chat. For a live hosted build, wire its `sendMessage()` function to `POST /api/v1/assistant/message` on the same deployed origin and render the returned `message.content`. The standalone `NEXORA-backup.html` runs as a local file and cannot reach a private backend unless you deploy the backend and explicitly configure a reachable HTTPS API origin. Do not expose the API key to make this work.

## Existing modules and readiness

- Website Builder: existing template/editor/preview/download flow is retained. The user previously tested Save/Load JSON in the standalone backup.
- AI Chat: backend provider now supports Gemini or the existing OpenAI-compatible provider; credentials and deployment configuration are still required.
- Login and cloud project storage: routes already exist but require Supabase project configuration and migrations.
- Image Creator, Video Creator, Learning, Business, Translation, Productivity: the supplied home UI contains tool entry points, but these are not complete production integrations in this source package. Each requires implementation and, for generated media, a suitable provider/API and credentials. No false “working” status is shown here.
- Deployment, mobile/browser QA, security review, and provider quota/cost checks remain before public launch.

## Local development

Use the repository's documented pnpm workspace workflow. This repository uses pnpm; match the pnpm version and lockfile requirements before installing dependencies. The API server requires `PORT` and environment variables above.


## Text tools API

The backend exposes `POST /api/v1/tools/text` for `learning`, `business`, `translation`, and `productivity` modes. Request JSON:
`{"tool":"translation","message":"Translate hello into Sinhala"}`.
It uses the configured server-side Gemini/OpenAI-compatible provider. The route inherits the assistant origin/rate-limit protection. The current standalone HTML UI still needs to be hosted and wired to this endpoint before these tool tiles become live.

## Image and video generation

Image/video generation is deliberately not faked. These require a separate provider account, API credentials, generation endpoint, storage for outputs, and quota/billing checks. This package does not claim these tools are live. Add provider credentials only as server-side secrets after selecting a provider; never put them in browser HTML.

## Release checklist

- Configure server secrets and exact CORS origin.
- Configure Supabase URL/keys and run migrations for login/project persistence.
- Connect the frontend tool panels to `/api/v1/assistant/message` and `/api/v1/tools/text`.
- Implement image/video provider adapters and secure output storage.
- Run `pnpm --filter @workspace/api-server run typecheck`, build and tests.
- Deploy frontend and backend over HTTPS; test on a phone and desktop.


## Feature status in this package

- Home-screen AI chat: connected to `POST /api/v1/assistant/message` when the hosted frontend and API server share the configured origin.
- Learning, Business, Translation, and Productivity: connected to `POST /api/v1/tools/text`; each tool has its own system instructions and uses the server-side Gemini/OpenAI-compatible provider.
- Website Builder: existing templates, theme/font choices, logo/image upload, preview, website download, and project save/load are preserved.
- AI Image Creator and AI Video Creator: the home-screen buttons clearly report that generation is not enabled. These require a selected provider, server-side credentials, provider-specific request handling, and testing; no image/video generation is falsely simulated.
- Account login and cloud project sync: require valid Supabase project settings and have not been activated by this package alone.

## Important deployment notes

1. Never put Gemini/OpenAI keys in the HTML or browser JavaScript. Add them only as server environment secrets.
2. Set `AI_ASSISTANT_ENABLED=true`, `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, and a model supported by the key/project.
3. Set `CORS_ORIGINS` to the exact hosted frontend origin. If frontend and API are deployed on different origins, configure the frontend API base URL in a future deployment-specific change; the current standalone HTML uses same-origin `/api` paths.
4. Set Supabase URL/anon key only when enabling account and cloud storage flows.
5. Run install, typecheck, build, API tests, and browser tests before public launch. This source package has not been fully built or deployed in this environment.


## Added media, account and cloud features

- Image generation endpoint: `POST /api/v1/media/image` using Gemini `generateContent` with image response modality. Configure `GEMINI_API_KEY` and `GEMINI_IMAGE_MODEL` (default `gemini-2.5-flash-image`).
- Video generation endpoints: `POST /api/v1/media/video` starts a background Gemini Interactions job; `GET /api/v1/media/video/:id` checks status. Configure `GEMINI_API_KEY` and `GEMINI_VIDEO_MODEL` (default `gemini-omni-1.2-flash`). Video availability depends on API account/model access and quota.
- Account dialog uses existing Supabase signup/signin endpoints and keeps the access token in the browser session (not localStorage).
- Cloud project save/load uses the existing authenticated `/api/v1/projects` routes.
- Storage upload and signed-download URL endpoints are available at `/api/v1/storage/upload` and `/api/v1/storage/download-url`; requests require a signed-in user. Create a private Supabase Storage bucket (default `nexora-projects`) and add policies restricting each user's objects to the first path segment matching `auth.uid()`.
- Run the SQL migration in `supabase/migrations` before using cloud projects. Configure `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Enable email/password auth in Supabase.

## Important limitations before launch

The API keys and Supabase project are not included. Google video-generation models may require a supported account/project and may incur charges. The browser UI polls video jobs for up to 150 seconds; longer jobs can be checked again using the returned job ID. The storage endpoint is available for app integrations but this UI currently uses the project JSON endpoint for cloud project save/load. Configure bucket policies before enabling uploads. Run typecheck, build, tests, security review, and deploy to HTTPS before public release.
