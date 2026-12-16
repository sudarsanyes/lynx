# SIDE A / LYNX

**SIDE A** is a metro inspired mood music selector and playback controller powered by **LYNX**. Describe a mood, let Gemini suggest songs, and listen to a complete ten track mix through Music Assistant.

## Current product behavior

- The app has three views: Mood, Now Playing, and Settings. Settings has expandable Gemini and Music Assistant sections. Music Assistant is the only provider offered by the UI; the playback device is selected from Mood or Settings.
- Gemini receives the listener's mood prompt and returns 20 distinct song suggestions and a short mood summary in one request. The API sends all 20 suggestions to Music Assistant catalogue search, ranks playable matches by title, artist, album, and year, removes duplicate MA items, and keeps the ten best.
- A mix is prepared only when exactly ten distinct playable tracks are found. LYNX shuffles once and keeps the planned sequence in its private backend session. It sends only the current track to the selected MA player; Music Assistant streams the audio directly to that player. LYNX never handles audio data.
- Mood shows preparation status and then a short summary of the playing mood. Now Playing shows current artwork and metadata, play/pause/stop, track progress, approximate remaining queue time, and reset. Tapping the track title reveals or hides the planned order. In the Electron app, a mini-player button opens a compact always-on-top window with only the artwork, transport controls, and progress bar; restore and close controls remain available.
- There are no skip, next, previous, or replay controls. The app does not use listening history, past feedback, likes, dislikes, or personal preference profiles.
- The frontend is fixed to Music Assistant. The API and shared contracts still contain an internal mock session path; no current UI invokes it. Spotify is not implemented.

## Architecture

SIDE A is a control plane, not an audio player or proxy. The React app calls the Fastify API. The API uses Gemini for candidate generation, Music Assistant for catalogue resolution and player control, and Supabase for signed in session persistence. Music Assistant streams audio directly to its selected player.

```text
Mood prompt → Gemini: 20 suggestions + short summary
             → LYNX API: search MA, rank and select 10, shuffle once
             → private LYNX queue: send current item to selected MA player
             → Music Assistant streams to that player
```

The system uses React, TypeScript, and Vite for the frontend; Node.js, TypeScript, and Fastify for the API; shared TypeScript contracts in `packages/contracts`; and Supabase Auth/Postgres for signed in sessions. Web and desktop builds use the same frontend, API, and contracts. Electron adds a shell and secure desktop settings bridge; it does not carry a separate UI fork. The detailed class style inventory, data contracts, routes, and state limits are in [ARCHITECTURE.md](./ARCHITECTURE.md).

### Sessions and sign in

Without sign in, the browser stores a session ID and the running API process keeps the queue and snapshot in memory. Guest sessions are lost when that API process stops. With Google sign in through Supabase Auth, one current session per user—including its private queue—is stored in Supabase Postgres with owner scoped Row Level Security. Authenticated API requests validate the Supabase access token and use the user's scoped Supabase client.

Persisted sessions can be restored by another signed in app instance only when it can reach the same API deployment and the API can reach Music Assistant. Playback state is currently refreshed through one second polling from an open client. If all clients close, an MA stream may continue, but automatic progression to the next item waits for a client to poll; an always running coordinator is future work.

### Credentials

- Supabase URL and publishable key are public client configuration. For local development, copy `apps/web/.env.example` to `apps/web/.env.local` and enter those values.
- Gemini API key is entered in Settings and sent to Fastify in the mood preparation request. Gemini key and model settings are stored on the current device: browser storage in web mode and Electron secure storage for the key in desktop mode (the model is in local storage).
- Music Assistant address, port, and player selection are stored locally. In web mode the access token uses browser local storage. In Electron, the token is encrypted using Electron `safeStorage` backed by Windows secure storage. The active API connection exists in that API process memory.
- `.env.local` files and the generated `apps/desktop/desktop-config.json` are gitignored. Never commit API keys, access tokens, or other credentials.

Google OAuth is configured in Supabase. Add the relevant app origin to Supabase Auth's allowed redirect URLs. For the Electron app, also allow `sidea://auth/callback`; Google sign in opens in the system browser and returns through that URL scheme.

## Run the web app locally

Requires Node.js 22.12 or newer and npm.

1. Copy `apps/web/.env.example` to `apps/web/.env.local` and configure the Supabase URL and publishable key if using sign in.
2. From the repository root, run `npm install`.
3. Run `npm run dev`.
4. Open [http://localhost:5173](http://localhost:5173). The Vite server proxies API calls to Fastify on port 3001.

Useful commands:

- `npm run dev` — start the API and web app.
- `npm run build:web` — build the shared Vite frontend and Fastify API for the web variant.
- `npm run build` — build all workspaces, including the Fastify API.
- `npm run start:web` — start Fastify in production mode, serving the built UI and `/api` from the same origin.
- `npm run typecheck` — typecheck all workspaces.
- `npm run desktop:dev` — build and launch the Electron app.
- `npm run build:desktop` — build the shared frontend/API and package a portable Windows executable under `release/`.
- `npm run desktop:exe` — compatibility alias for `npm run build:desktop`.

`build:web` builds both UI and API assets; `start:web` serves the UI and API together from Fastify. Configure `PORT`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the web host environment. Music Assistant must be reachable from the Fastify host. For local UI development, `npm run dev` uses Vite on port 5173 and proxies `/api` requests to Fastify on port 3001.

## Windows desktop app

Electron starts the same Fastify API on `127.0.0.1:43127`, serves the built Vite app, and displays a protected frameless window with a custom close control and drag cue. While playing, Now Playing can switch the window to a fixed-size 360×460 always-on-top mini player; restoring it returns to the saved full window bounds. Gemini and Music Assistant credentials are not bundled in the executable. Music Assistant must be reachable from the PC on the local network. The desktop API port is fixed; another process using it must be stopped before launch.

Closing the app requests a stop for MA players with active LYNX controlled sessions, then closes Fastify and exits. If MA or the network is unavailable, the app cannot confirm that MA received the stop command. The executable is portable; Electron data and securely stored secrets live in the app's per user application data directory.

## API outline

- `GET /api/health`
- `GET /api/providers/music-assistant/status`
- `POST /api/providers/music-assistant/connect`
- `DELETE /api/providers/music-assistant/connection`
- `POST /api/sessions/prepare`
- `GET /api/sessions/active` (signed in)
- `GET /api/sessions/:sessionId`
- `GET /api/sessions/:sessionId/queue` (explicit queue reveal)
- `POST /api/sessions/:sessionId/artwork`
- `POST /api/sessions/:sessionId/commands` (`play`, `pause`, `stop`, `reset`)

In development, Gemini request and response diagnostics are returned by the API and printed by the frontend to the browser console. Production responses omit those diagnostics. The Gemini key is redacted from Fastify request logs.

## Project status and roadmap

**Implemented:** three view React UI; provider pinned to Music Assistant in the UI; Gemini prompt analysis and 20 song suggestions; MA catalogue matching and exact ten track enforcement; private backend queue and single track at a time MA playback; playback controls and client polled progression; album art fallback; Google sign in; Supabase per user session persistence; local web API and portable Windows Electron app with normal quit shutdown.

**Remaining:** WebSocket updates; an always running playback coordinator; more robust cross instance MA connection ownership; deployment hardening; Spotify adapter; Docker Compose; PWA work. The currently retained backend mock path is not available in the UI and can be removed separately if no longer needed.

## Design principles

- Start only a complete mix of ten distinct playable tracks.
- Keep one shuffled queue in LYNX; expose it only on explicit reveal.
- Let the provider stream the audio to its own player; LYNX handles metadata and control only.
- Keep mood analysis separate from catalogue and playback services.
- Use a phone first black, white, and grey Metro inspired layout with expressive typography, generous spacing, and artwork at the center of Now Playing.
- Explain failures clearly and never start a shorter mix silently.
