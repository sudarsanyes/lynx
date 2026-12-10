# SIDE A / LYNX

**SIDE A** is a focused music-listening experience powered by **LYNX**, its provider-neutral curation and playback engine. Describe a mood, receive a complete set of ten distinct playable tracks, and listen through a deliberately linear session.

## Playback architecture decision

SIDE A / LYNX is a **music selector and playback controller**, not an audio player or proxy. It will never receive, decode, relay, or store audio streams. LYNX selects tracks and a playback device through the chosen provider's API, then sends playback controls. The provider streams audio directly to its selected player. Music Assistant control is implemented; Spotify control is future work. The mock provider simulates playback and produces no audio.

## Sign-in and shared sessions — agreed direction

- **No signup:** SIDE A stays browser/API-process scoped. The browser remembers its session ID; the running LYNX API holds the guest queue in memory. Other browsers/devices cannot discover or control that session.
- **Google sign-in:** Google SSO authenticates the listener through Supabase Auth; Supabase Postgres stores the user's one current session and queue. Any SIDE A instance signed in as the same user can restore and control it through the same reachable LYNX API. Automatic progression without a connected client still needs an always-on coordinator.

Google SSO uses Supabase Auth. Signed-in sessions are stored in Supabase Postgres as one current playback session per user, including the private ten-track queue and public playback snapshot. Row Level Security binds each row to `auth.uid()`, and the API verifies the caller's Supabase access token before it reads or writes session data. The migration is in `supabase/migrations/`. During local development, the API loads the web app's Supabase URL and publishable key from `apps/web/.env.local`; set those variables in the API deployment environment too. MA connection credentials remain browser-local and in the active API connection, and are not part of the persisted playback row.

For local development, copy `apps/web/.env.example` to `apps/web/.env.local` and fill in the Supabase project URL and publishable key. Copy `apps/api/.env.example` to `apps/api/.env.local` and fill in `GEMINI_API_KEY`; `GEMINI_MODEL` is optional and defaults to `gemini-3.5-flash-lite`. Enable Google under Supabase Auth providers and allow the local app origin (`http://localhost:5173`) in Supabase Auth's redirect URL list. Add each deployed app origin there when hosting the frontend elsewhere.

> **Project status:** The React/Vite three-tab frontend calls a Fastify API for mood-session preparation and playback controls. Gemini returns 20 song suggestions and a short mood summary in one request; Music Assistant searches its catalogue, and LYNX selects the ten best distinct playable matches for its private queue. MA receives only the current track at a time. Signed-in users' snapshots and queues are stored in Supabase and can be restored by any instance signed into the same account that can reach the same LYNX API. Guest sessions remain in API memory. MA track progression currently depends on client polling the running API; an always-on playback coordinator remains future work.

## What v0.1 is

v0.1 uses Gemini to suggest 20 songs for a mood prompt, then resolves them through the selected source. For Music Assistant, all 20 suggestions are searched against the MA catalogue; LYNX scores the playable results by title, artist, album, and year fit, removes duplicate tracks, and keeps the ten highest-scoring matches. The mock source provides simulated playback without external credentials; the Music Assistant source resolves matched tracks and streams through a selected MA player.

The Gemini mood analyzer accepts a typed prompt request and returns 20 distinct song suggestions as title, artist, and optional album/year, plus a concise mood summary in the same response. It does not read a local song fixture or access Music Assistant. LYNX sends every suggestion to the selected playback source. For Music Assistant, the backend searches all 20 suggestions by title and artist, scores playable MA results by metadata fit, deduplicates them, then keeps the ten best distinct playable tracks in its private queue. The original prompt and short summary are retained in the session; Mood shows the summary followed by “is playing” when playback is active. Older sessions without a Gemini summary show a short excerpt of the original prompt. The simulated mock source uses ten suggestions as synthetic tracks and does not play audio. The session API returns a public `SessionSnapshot` with the mood text, current track, progress, and aggregate remaining queue duration, but does not expose the candidate result or upcoming tracks. As an Easter egg, tapping the Now Playing track title requests the exact shuffled order through a separate queue endpoint; signed-in requests remain user-scoped, while guest requests use the in-memory session. Tapping the title again or the revealed list hides it. The Gemini adapter is isolated behind the `MoodSearchService` interface, so a different model can replace it without changing session or provider logic.

## The v0.1 listening flow

1. The listener enters a free-form mood prompt.
2. Gemini interprets the mood prompt and returns 20 distinct song suggestions behind the provider-neutral `MoodSearchService` interface.
3. The selected source resolves the suggestions. With Music Assistant, LYNX calls MA `music/search` for all 20 titles/artists, scores playable results by title, artist, album, and year fit, deduplicates actual MA URIs, and selects the ten highest-scoring matches.
4. The backend validates **exactly ten distinct playable tracks**. It never silently starts a shorter session; if MA cannot resolve ten, LYNX reports an error and does not queue or play a partial mix.
5. The backend shuffles the ten resolved tracks exactly once and retains the canonical sequence privately for the session. The browser sees the current track, progress, and aggregate remaining queue duration, not an upcoming-track list.
6. With Music Assistant selected, LYNX sends only the current URI to the selected MA player. MA streams that one item; LYNX detects completion and sends the next item from its private queue. MA never receives upcoming tracks. With the mock source selected, playback and progression are simulated by the API.
7. Play, pause/resume, stop, and reset are sent through the selected source. The session ends after the tenth track completes.

For guests, the API process's in-memory session map holds the private ten-track sequence and public session; guests' browsers save only the session ID. Guest sessions are lost when the API restarts. Signed-in sessions are also cached in memory while active, but the queue and snapshot are persisted in Supabase and can be restored after an API restart by an authenticated request. For MA sessions, MA reports the current stream's playback state and position; LYNX owns the current track number and sends the next URI when the API detects completion during a session poll. The browser polls the session endpoint while playback runs.

### Playback controls and boundaries

v0.1 supports play, pause, resume, stop, and reset. MA sessions use the selected Music Assistant player for the current stream only; LYNX retains the sequence and advances it. Mock-source sessions use simulated playback and a simulated device.

There is no skip, next, previous, or replay control. The queue stays hidden by default; the Now Playing title is an easter egg that reveals the planned order without allowing edits or reshuffling. Reset clears the session, and a new listening session starts from a new mood prompt.

## Personalisation and data

v0.1 does not use listening history, past feedback, likes, dislikes, or personal preference profiles. Gemini generates song suggestions from the prompt; Music Assistant resolves those suggestions to playable catalogue tracks. Spotify remains future work.

## Planned architecture

For a concise class-style inventory of the current contracts, UI, Gemini curation, API, and planned service boundaries, see [ARCHITECTURE.md](./ARCHITECTURE.md). It distinguishes implemented code from the target architecture.

The system is divided into product, application, and provider layers:

- **SIDE A frontend:** A React and TypeScript single-page application built with Vite. It uses a 360 CSS-pixel Android phone width as its narrow-screen baseline and expands up to 430px when there is room. Mood includes a focus-aware prompt watermark and an MA-only playback-device picker. Now Playing shows current-track progress and an approximate remaining-time summary for the whole queue. If artwork is missing, synthetic, or fails to load, the API can look up the album and artist in MusicBrainz and retrieve the release front cover from Cover Art Archive; results are cached and lookup is best-effort. The monochrome SIDE A cassette icon is the final local fallback.
- **Shared contracts:** TypeScript models for providers, tracks, playback devices, preparation progress, session snapshots, and playback commands. The client snapshot exposes the current track, progress, and aggregate remaining queue duration; the backend retains the hidden queue.
- **LYNX backend:** A Node.js and TypeScript service built with Fastify. It coordinates Gemini mood analysis, provider resolution, exact-ten enforcement, one-time shuffle, private queue ownership, and source-specific playback.
- **Provider boundary:** The mood analyzer is separate from the playback provider. LYNX uses provider APIs to resolve tracks, select a player, and control playback. Music Assistant streams audio directly to its selected player; LYNX owns the multi-track session sequence and never handles audio bytes. The mock source simulates resolution/playback. Album art uses provider artwork when available, with a MusicBrainz and Cover Art Archive lookup as a fallback for synthetic or broken images. Future providers can implement the same selection/control boundary.
- **Persistence:** Signed-in users have one current session row in Supabase Postgres, keyed by their Supabase user ID. The row contains the private queue, snapshot, provider, selected device, status, and timing data; RLS restricts access to the owner. Guests remain in the API's in-memory session map, with the session ID in browser storage. Provider selection, device selection, and MA reconnect settings remain browser-local.
- **Live updates:** The UI currently polls the API once per second while playing. WebSocket events are a future option for playback state, track changes, progress, and completion.
- **Local development and delivery:** Docker Compose is the planned local orchestration path. A Progressive Web App (PWA) experience is a future direction for installability and a polished app-like shell.

The frontend does not receive the full queue during normal session updates; the full order is returned only after the user reveals it from Now Playing. Playback decisions and queue progression stay on the backend. Signed-in session state is restored from Supabase by authenticated API calls; guest state is restored by session ID only while the API process remains alive. Cross-device access requires each client to reach the same API deployment. The API must also have a working MA connection to resume controlling MA playback.

## Technology direction

| Area | Current choice / status |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, TypeScript, Fastify |
| Shared session persistence | Supabase Postgres, linked to the authenticated Supabase user (implemented) |
| Playback updates | HTTP polling every second while playing (implemented); WebSocket is future work |
| Local orchestration | npm workspaces and concurrent Vite/Fastify dev servers (implemented); Docker Compose is future work |
| App-like experience | PWA direction (future work) |

## Vercel hosting

The repository is configured for a Vercel web deployment from the repository root: Vercel builds the `@lynx/web` workspace and serves `apps/web/dist`. Rewrites route `/api/health`, `/api/providers/*`, and `/api/sessions/*` through the standard `/api/relay` Vercel Function to the persistent LYNX API, keeping the browser same-origin and the proxy credential out of client code.

The Fastify API must run on an always-on host that can reach Music Assistant on the home network. Vercel cannot directly reach the private `192.168.x.x` Music Assistant address, and LYNX currently keeps the active MA connection and guest queue in API process memory. Expose the persistent API to Vercel through a stable HTTPS endpoint/tunnel; do not expose the MA server itself. Before sharing the Vercel URL publicly, add access protection or request limits because guest session routes do not require a SIDE A account.

Set these Vercel environment variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `LYNX_API_ORIGIN` — HTTPS origin for the persistent API, with no path.
- `LYNX_PROXY_TOKEN` — long random secret shared with the API host; server-side only.

Set these on the API host:

- `GEMINI_API_KEY` and optional `GEMINI_MODEL`
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `LYNX_PROXY_TOKEN` — the same secret used by the Vercel project.

Local development leaves `LYNX_PROXY_TOKEN` unset and continues to use the Vite `/api` proxy. The Vercel project and API endpoint still need to be linked/configured before a working hosted deployment can be published.

React, TypeScript, Vite, Node.js, and Fastify are implemented. Google OAuth and Supabase Auth are integrated. Supabase Postgres per-user session persistence and its RLS migration are implemented. WebSocket events, Docker Compose, an always-on playback coordinator, and PWA packaging remain planned.

## Run locally

Requires Node.js 22.12 or newer and npm. From the repository root:

1. Run npm install once.
2. Run npm run dev.
3. Open http://localhost:5173.

The frontend runs on port 5173, and the API runs on port 3001. The frontend dev server proxies API requests to the backend. `GET /api/health` reports API status. Signed-in session routes use the Supabase access token; `GET /api/sessions/active` restores the current session for that user. `POST /api/sessions/prepare` accepts `{ moodPrompt, providerId, selectedDeviceId }`. Gemini returns 20 song suggestions and a short mood summary; when `providerId` is `music-assistant`, the API searches all suggestions through MA, ranks playable metadata matches, and returns ready only after ten unique tracks are found. Starting sends only the first URI to the selected MA player. While playback is active, each session poll reads MA state and current media URI, updates the public snapshot when MA moves to another item from LYNX's lineup, and starts the next URI when MA reports the current track finished. MA never receives LYNX's ten-track queue. Pause, play/resume, and stop are sent to the active player queue; reset stops and clears playback and deletes the session. The mock provider remains simulated. The public session snapshot includes the original mood prompt, its short Gemini summary, current playback, and `queueRemainingMs`, an estimate for the unplayed current track plus later tracks. Signed-in sessions restore from Supabase after refresh or API restart; guest sessions restore only while the API process retains its in-memory session. Browser updates use one-second HTTP polling. The MA token is stored in browser localStorage for reconnects and is not returned by the API.

Useful commands:

- npm run dev — start the frontend and API together.
- npm run build — build both workspaces.
- npm run typecheck — type-check both workspaces.

## Design principles

- **A complete session:** A session starts only when ten distinct, playable tracks are ready.
- **One intentional sequence:** Shuffle once and keep queue ownership on the backend; while playing, the connected client polls for status and prompts MA track progression.
- **Provider neutrality:** Keep the product and session logic independent of provider-specific APIs.
- **Control-plane only:** SIDE A / LYNX sends provider commands and displays metadata/status; it never receives or handles audio. Music Assistant streams to its selected player; the mock source simulates playback.
- **Local-first foundations:** Keep session state in the app’s own persistence layer and avoid requiring third-party accounts for the demo.
- **Metro-inspired experience:** Use panorama-style navigation, a black, white, and grey palette, large expressive lowercase headings, generous whitespace, and album artwork as the focus of Now Playing. Avoid content grids and dashboard clutter.
- **Clear failure behavior:** Explain when a complete set cannot be prepared; never quietly lower the track count.

## Roadmap

### v0.1 — implemented

- [x] Build the React/TypeScript frontend and Fastify backend.
- [x] Define provider-neutral session, curation, and playback contracts.
- [x] Generate 20 Gemini song suggestions and a short mood summary; resolve suggestions through Music Assistant.
- [x] Rank MA catalogue matches and require ten distinct playable tracks before a session can start.
- [x] Shuffle once and keep the queue private and backend-owned; send one track at a time to MA.
- [x] Provide simulated mock playback without an audio source.
- [x] Route play, pause, resume, stop, and reset through the selected source.
- [x] Advance tracks during session polling and complete after track ten.
- [x] Restore signed-in sessions from Supabase; keep guest sessions in API memory and restore them by browser-saved session ID.
- [x] Provide Google SSO and persist each signed-in user's session and hidden queue in Supabase Postgres with owner-only RLS.

### Remaining work

- Add WebSocket playback events and progress updates.
- Add an always-on backend coordinator so MA playback progresses without an open client polling the API.
- Add Docker Compose for local development and the planned PWA app shell.

### Later releases — Additional providers and durability

- Add Spotify and other providers behind the same provider contract.
- Define provider-specific account linking, device behavior, playback capabilities, and error handling.
- Harden session recovery and deployment for the selected providers.

Spotify and additional provider integrations remain future work; Music Assistant playback is part of the current v0.1 implementation.

## Current status

The three-tab metro-inspired frontend uses API-backed sessions and a Now Playing view-model mapping. Gemini returns 20 mood-matched song suggestions and a short prompt summary in the same request; MA searches all 20 suggestions and LYNX ranks playable catalogue matches by metadata fit, removes duplicates, and selects the ten best distinct tracks. In development, the browser console shows the Gemini model, exact prompts, and raw response for debugging; API responses omit these diagnostics in production. The summary and original prompt are kept in the session; Mood displays the short summary with “is playing” while the session is active. LYNX keeps the shuffled sequence in its private backend queue and sends one URI at a time to MA for streaming. MA reports current-stream progress; LYNX owns track progression during client polling and returns aggregate remaining queue duration. Settings stores the MA token locally, masks it in the access-token field, offers a clear button, and reconnects on load unless auto-reconnect was disabled. Provider and selected player are stored locally, and the MA player is selectable on Mood. Google sign-in and sign-out and Supabase session persistence are implemented; each signed-in user's current session and hidden queue are persisted with RLS and restored through authenticated API calls. Guest sessions remain API-process-local. Spotify, WebSocket events, an always-on playback coordinator, Docker Compose, and PWA functionality remain future work.
