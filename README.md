# SIDE A / LYNX

**SIDE A** is a focused music-listening experience powered by **LYNX**, its provider-neutral curation and playback engine. Describe a mood, receive a complete set of ten distinct playable tracks, and listen through a deliberately linear session.

## Playback architecture decision

SIDE A / LYNX is a **music selector and playback controller**, not an audio player or proxy. It will never receive, decode, relay, or store audio streams. LYNX selects tracks and a playback device through the chosen provider's API, then sends playback controls. The provider streams audio directly to its selected player. Music Assistant control is implemented; Spotify control is future work. The mock provider simulates playback and produces no audio.

## Sign-in and shared sessions — agreed direction

- **No signup:** SIDE A stays browser/API-process scoped. The browser remembers its session ID; the running LYNX API holds the guest queue in memory. Other browsers/devices cannot discover or control that session.
- **Google sign-in:** Google SSO authenticates the listener through Supabase Auth; Supabase Postgres stores the user's one current session and queue. Any SIDE A instance signed in as the same user can restore and control it through the same reachable LYNX API. Automatic progression without a connected client still needs an always-on coordinator.

Google SSO uses Supabase Auth. Signed-in sessions are stored in Supabase Postgres as one current playback session per user, including the private ten-track queue and public playback snapshot. Row Level Security binds each row to `auth.uid()`, and the API verifies the caller�s Supabase access token before it reads or writes session data. The migration is in `supabase/migrations/`. The API loads the web app�s local Supabase URL and publishable key during local development; set these for the API deployment as well. MA connection credentials remain specific to the running API connection and are not part of the persisted playback row.

For local development, set `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `apps/web/.env.local` (see `apps/web/.env.example`), set `GEMINI_API_KEY` in `apps/api/.env.local` (copy `apps/api/.env.example`), enable Google under Supabase Auth providers, and allow `http://localhost:5173` as a redirect URL. `GEMINI_MODEL` is optional and defaults to `gemini-3.5-flash-lite`.

> **Project status:** The React/Vite three-tab frontend calls a Fastify API for mood-session preparation and playback controls. Gemini interprets the listener mood and generates 20 song suggestions; Music Assistant resolves those suggestions against its own catalogue. LYNX resolves ten distinct playable tracks and keeps their order in its private queue. With Music Assistant selected, LYNX sends one current track at a time; MA never receives the ten-track queue. Signed-in users� session and queue are stored in Supabase and can be restored by any instance signed into the same account that can reach the same LYNX API. Guests remain browser/API-process scoped. Background playback progression still depends on the running API and a live coordinator request; a durable always-on worker is future work.

## What v0.1 is

v0.1 uses Gemini to suggest 20 songs for a mood prompt, then resolves them through the selected source. For Music Assistant, all 20 suggestions are searched against the MA catalogue; LYNX scores the playable results by title, artist, album, and year fit, removes duplicate tracks, and keeps the ten highest-scoring matches. The mock source provides simulated playback without external credentials; the Music Assistant source resolves matched tracks and streams through a selected MA player.

The Gemini mood analyzer accepts a typed prompt request and returns 20 distinct song suggestions as title, artist, and optional album/year. It does not read a local song fixture or access Music Assistant. LYNX sends every suggestion to the selected playback source. For Music Assistant, the backend searches all 20 suggestions by title and artist, scores playable MA results by metadata fit, deduplicates them, then keeps the ten best distinct playable tracks in its private queue. The simulated mock source uses ten suggestions as synthetic tracks and does not play audio. The session API does not expose the candidate result or LYNX queue in normal snapshots: it returns a public `SessionSnapshot` with the current track, progress, and aggregate remaining queue duration. As an Easter egg, tapping the Now Playing track title requests the exact shuffled order through a separate queue endpoint; signed-in requests remain user-scoped, while guest requests use the in-memory session. Tapping the title again or the revealed list hides it. The Gemini adapter is isolated behind the `MoodSearchService` interface, so a different model can replace it without changing session or provider logic.

## The v0.1 listening flow

1. The listener enters a free-form mood prompt.
2. Gemini interprets the mood prompt and returns 20 distinct song suggestions behind the provider-neutral `MoodSearchService` interface.
3. The selected source resolves the suggestions. With Music Assistant, LYNX calls MA `music/search` for all 20 titles/artists, scores playable results by title, artist, album, and year fit, deduplicates actual MA URIs, and selects the ten highest-scoring matches.
4. The backend validates **exactly ten distinct playable tracks**. It never silently starts a shorter session; if MA cannot resolve ten, LYNX reports an error and does not queue or play a partial mix.
5. The backend shuffles the ten resolved tracks exactly once and retains the canonical sequence privately for the session. The browser sees the current track, progress, and aggregate remaining queue duration, not an upcoming-track list.
6. With Music Assistant selected, LYNX sends only the current URI to the selected MA player. MA streams that one item; LYNX detects completion and sends the next item from its private queue. MA never receives upcoming tracks. With the mock source selected, playback and progression are simulated by the API.
7. Play, pause/resume, stop, and reset are sent through the selected source. The session ends after the tenth track completes.

While the API process is running, its in-memory session map is the source of truth for LYNX's private ten-track sequence and public session. For MA sessions, MA reports only the current stream's playback state and position; LYNX owns the current track number and decides when to send the next URI. The browser polls the session endpoint while playback runs. The browser saves only the session ID and requests a fresh public snapshot after refresh; it does not save the queue. Restarting the API loses the LYNX session record.

### Playback controls and boundaries

v0.1 supports play, pause, resume, stop, and reset. MA sessions use the selected Music Assistant player for the current stream only; LYNX retains the sequence and advances it. Mock-source sessions use simulated playback and a simulated device.

There is no skip, next, previous, or replay control. Listeners cannot reorder, inspect, or reshuffle the queue. A new listening session is created through a new mood prompt.

## Personalisation and data

v0.1 does not use listening history, past feedback, likes, dislikes, or personal preference profiles. Gemini generates song suggestions from the prompt; Music Assistant resolves those suggestions to playable catalogue tracks. Spotify remains future work.

## Planned architecture

For a concise class-style inventory of the current contracts, UI, Gemini curation, API, and planned service boundaries, see [ARCHITECTURE.md](./ARCHITECTURE.md). It distinguishes implemented code from the target architecture.

The system is divided into product, application, and provider layers:

- **SIDE A frontend:** A React and TypeScript single-page application built with Vite. It uses a 360 CSS-pixel Android phone width as its narrow-screen baseline and expands up to 430px when there is room. Mood includes a focus-aware prompt watermark and an MA-only playback-device picker. Now Playing shows current-track progress and an approximate remaining-time summary for the whole queue. If artwork is synthetic (such as the mock vector cover) or a provider image fails to load, the API can look up the album and artist in MusicBrainz and retrieve the release front cover from Cover Art Archive; results are cached and lookup is best-effort.
- **Shared contracts:** TypeScript models for providers, tracks, playback devices, preparation progress, session snapshots, and playback commands. The client snapshot exposes the current track, progress, and aggregate remaining queue duration; the backend retains the hidden queue.
- **LYNX backend:** A Node.js and TypeScript service built with Fastify. It coordinates mock mood analysis, provider resolution, exact-ten enforcement, one-time shuffle, private queue ownership, and source-specific playback.
- **Provider boundary:** The mood analyzer is separate from the playback provider. LYNX uses provider APIs to resolve tracks, select a player, and control playback. Music Assistant streams audio directly to its selected player; LYNX owns the multi-track session sequence and never handles audio bytes. The mock source simulates resolution/playback. Album art uses provider artwork when available, with a MusicBrainz and Cover Art Archive lookup as a fallback for synthetic or broken images. Future providers can implement the same selection/control boundary.
- **Persistence:** Signed-in users have one current session row in Supabase Postgres, keyed by their Supabase user ID. The row contains the private queue, snapshot, provider, selected device, status, and timing data; RLS restricts access to the owner. Guests remain in the API�s in-memory session map, with the session ID in browser storage. Provider selection, device selection, and MA reconnect settings remain browser-local.
- **Live updates (planned):** WebSocket events can carry playback state, track changes, progress, and completion from the backend to connected clients.
- **Local development and delivery:** Docker Compose is the planned local orchestration path. A Progressive Web App (PWA) experience is a future direction for installability and a polished app-like shell.

The frontend never owns or receives the full queue. Playback decisions and queue progression stay on the backend. Signed-in session state is restored from Supabase by authenticated API calls; guest state is restored by session ID only while the API process remains alive. Cross-device access requires each client to reach the same API deployment. The API must also have a working MA connection to resume controlling MA playback.

## Technology direction

| Area | Planned choice |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, TypeScript, Fastify |
| Shared session persistence | Supabase Postgres, linked to the authenticated Supabase user |
| Playback updates | WebSocket |
| Local orchestration | Docker Compose |
| App-like experience | PWA direction |

React, TypeScript, Vite, Node.js, TypeScript, and Fastify are implemented. Google OAuth and Supabase Auth are integrated. Supabase Postgres per-user session persistence and its RLS migration are implemented. WebSocket events, Docker Compose, an always-on playback coordinator, and PWA packaging remain planned.

## Run the scaffold

Requires Node.js 22.12 or newer and npm. From the repository root:

1. Run npm install once.
2. Run npm run dev.
3. Open http://localhost:5173.

The frontend runs on port 5173, and the API runs on port 3001. The frontend dev server proxies API requests to the backend. `GET /api/health` reports API status. Signed-in session routes use the Supabase access token; `GET /api/sessions/active` restores the current session for that user. `POST /api/sessions/prepare` accepts `{ moodPrompt, providerId, selectedDeviceId }`. Gemini returns 20 song suggestions; when `providerId` is `music-assistant`, the API resolves candidates through MA and returns ready only after ten unique playable tracks are found. Starting the session sends only the first URI to the selected MA player. The API polls MA state and current media URI, updates the public snapshot when MA moves to another item from LYNX's lineup, and starts the next URI when MA reports the current track finished. MA never receives LYNX's ten-track queue. Pause, play, stop, and reset are sent to the active player queue. The mock provider remains simulated. The public session snapshot includes `queueRemainingMs`, an aggregate duration for the unplayed part of the current track plus later tracks. Signed-in sessions restore from Supabase after refresh or API restart; guest sessions restore only while the API process retains its in-memory session. Browser updates use one-second HTTP polling. The MA token is stored in browser localStorage for reconnects and is not returned by the API.

Useful commands:

- npm run dev — start the frontend and API together.
- npm run build — build both workspaces.
- npm run typecheck — type-check both workspaces.

## Design principles

- **A complete session:** A session starts only when ten distinct, playable tracks are ready.
- **One intentional sequence:** Shuffle once, then let the backend progress through the session without listener queue management.
- **Provider neutrality:** Keep the product and session logic independent of provider-specific APIs.
- **Control-plane only:** SIDE A / LYNX sends provider commands and displays metadata/status; it never receives or handles audio. Music Assistant streams to its selected player; the mock source simulates playback.
- **Local-first foundations:** Keep session state in the app’s own persistence layer and avoid requiring third-party accounts for the demo.
- **Metro-inspired experience:** Use panorama-style navigation, a black, white, and grey palette, large expressive lowercase headings, generous whitespace, and album artwork as the focus of Now Playing. Avoid content grids and dashboard clutter.
- **Clear failure behavior:** Explain when a complete set cannot be prepared; never quietly lower the track count.

## Roadmap

### v0.1 — Gemini curation with provider playback

- Build the React and TypeScript frontend and the Fastify backend.
- Define generic provider and curation interfaces.
- Implement Gemini mood interpretation and 20-song suggestion generation, then resolve suggestions against Music Assistant.
- Resolve candidates through Music Assistant search and map its returned track URIs and metadata.
- Require ten distinct playable tracks before a session can start.
- Shuffle once and keep the queue private and backend-owned.
- Keep the ten-track session queue in LYNX; send one track at a time to the selected MA player.
- Keep simulated mock playback available as an offline source.
- Route play, pause, resume, stop, and reset through the selected source.
- Send playback events and progress over WebSocket; advance tracks automatically and complete after track ten.
- Restore a session after browser refresh using its saved ID; keep the private queue server-side.
- Add Google SSO and Supabase Auth without requiring a separate SIDE A username/password.
- Persist each signed-in user�s current session and hidden queue in Supabase Postgres with owner-only RLS; keep guest sessions process-local.
- Add Docker Compose for local development and document the eventual PWA direction.

### Later releases — Additional providers and durability

- Add Spotify and other providers behind the same provider contract.
- Define provider-specific account linking, device behavior, playback capabilities, and error handling.
- Keep no-signup use browser-scoped; signed-in users can restore their shared session from any device.
- Revisit session recovery and deployment needs based on real provider behavior.

Spotify and additional provider integrations remain future work; Music Assistant playback is part of the current v0.1 implementation.

## Current status

The three-tab metro-inspired frontend uses API-backed sessions and a Now Playing view-model mapping. Gemini returns 20 mood-matched song suggestions; MA searches all 20 and LYNX ranks playable catalogue matches by metadata fit, removes duplicates, and selects the ten best distinct tracks. The Music Assistant path resolves ten unique playable tracks; LYNX keeps the sequence in its private backend queue and sends one URI at a time to MA for streaming. MA reports current-stream progress; LYNX owns track progression and returns only aggregate remaining queue duration. The mock source remains simulated. Settings stores the MA token locally, masks it in the access-token field, offers a clear button, and reconnects on load when the API reports a disconnected MA provider. Provider and selected player are stored locally, and the MA player is also selectable on Mood. Google sign-in is integrated; each signed-in user�s single current session and hidden queue are persisted in Supabase Postgres with RLS and restored through authenticated API calls. Guest sessions remain API-process-local. Spotify, WebSocket events, a durable background playback coordinator, Docker Compose, and PWA functionality remain unimplemented.
