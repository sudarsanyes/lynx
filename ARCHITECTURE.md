# SIDE A / LYNX — Architecture Design

## Current status

SIDE A is a mood based music selector and playback controller. The frontend is React/TypeScript/Vite, the API is Node.js/TypeScript/Fastify, and shared contracts live in `packages/contracts`. The UI is fixed to Music Assistant; Gemini and Music Assistant settings are separate expandable sections. Gemini returns 20 song suggestions and a short mood summary. LYNX searches all suggestions in Music Assistant, ranks playable catalogue results, keeps ten distinct matches, shuffles once, and privately owns the queue. It sends one current item at a time to MA, which streams directly to its player. Signed in sessions persist in Supabase; guest sessions live in API memory.

The API still accepts `providerId: "mock"` for an internal simulated session path. The current UI cannot select or invoke it. Spotify exists only as a reserved contract/database value and has no adapter or working route. Web and desktop are build targets from this same branch and share the UI, API, and contracts; Electron adds only the desktop shell, lifecycle, OAuth callback, and secure settings bridge.

## Playback boundary

SIDE A / LYNX is a **music selector and playback controller**, never an audio player or proxy. It does not receive, decode, relay, or store audio streams. It requests catalogue matches and playback control from the provider. Music Assistant streams directly to the chosen MA player. The Gemini mood analyzer is an independent candidate generator, not a playback provider.

## Class style system map

```mermaid
classDiagram
  direction TB
  class App {
    activeView: mood | now-playing | settings
    miniPlayer: boolean
    selectedDeviceId: string | null
    session: SessionSnapshot | null
    authSession: Supabase Session | null
    musicAssistantConnection: MusicAssistantConnectionStatus
    restoreSavedSession()
    prepareMood(request)
    startSession(sessionId)
    handleSessionCommand(request)
    changeDevice(deviceId)
    pollPlayingSessionEverySecond()
  }
  class MoodView {
    moodPrompt / preparation phase
    focus aware prompt watermark
    MA playback device picker
    Enter and CtrlEnter submit
    prepare and resume actions
  }
  class NowPlayingView {
    artwork and current track metadata
    play / pause / stop / reset
    progress and queue remaining estimate
    title toggles hidden queue reveal
    desktop mini-player toggle while playing
  }
  class SettingsView {
    Google sign in / sign out
    expandable Gemini key and model
    expandable MA address / port / token / player
    connect / reconnect / disconnect
  }
  class LynxApiClient {
    prepareSession()
    getSession() / getActiveSession()
    getSessionQueue()
    findSessionTrackArtwork()
    sendSessionCommand()
    logs Gemini diagnostics in development
  }
  class FastifyServer {
    health and MA connection routes
    prepare / active / get / queue / artwork routes
    playback commands
    optional Supabase bearer authentication
    serves SPA in production web / desktop mode
  }
  class MockSessionService {
    Gemini shortlist orchestration
    MA candidate resolution and top ten selection
    exact ten validation and one shuffle
    private session map and progression
    signed in persistence
  }
  class MoodSearchService {
    search(request, config): MoodSearchResult
  }
  class GeminiMoodSearchService {
    one prompt request per mix
    20 unique song suggestions
    short mood summary
    development diagnostics
  }
  class MusicAssistantProvider {
    connect / status / disconnect
    search and resolve candidate
    play one current track
    queue controls and playback state
  }
  class SupabaseSessionStore {
    validate access token and user
    save / load / delete one user session
  }
  class PlaybackSessionsTable {
    user_id primary key
    snapshot jsonb and private queue jsonb
    selected device and playback timing
    RLS: auth.uid equals user_id
  }
  class ElectronMain {
    start Fastify on 127.0.0.1:43127
    protected frameless BrowserWindow
    OAuth system browser and sidea callback
    encrypted secrets with safeStorage
    stop MA sessions then close API
    resize and pin compact mini-player window
  }
  class ElectronPreload {
    scoped secret and auth IPC
    safe external HTTPS open
    close window
  }
  class NowPlayingViewModel {
    title / artist / album / artwork
    progress and elapsed / remaining labels
    queue remaining message
    toNowPlayingViewModel(session)
  }
  class Contracts {
    provider / track / mood types
    preparation and session snapshots
    device and command types
  }
  App --> MoodView
  App --> NowPlayingView
  App --> SettingsView
  App --> LynxApiClient
  App ..> Contracts
  MoodView ..> Contracts
  NowPlayingView --> NowPlayingViewModel
  LynxApiClient --> FastifyServer
  FastifyServer --> MockSessionService
  FastifyServer --> MusicAssistantProvider
  MockSessionService --> MoodSearchService
  GeminiMoodSearchService ..|> MoodSearchService
  MockSessionService --> MusicAssistantProvider : current UI flow
  MockSessionService --> SupabaseSessionStore : authenticated sessions
  SupabaseSessionStore --> PlaybackSessionsTable
  ElectronMain --> FastifyServer : local process
  ElectronMain --> ElectronPreload
  ElectronPreload --> SettingsView : limited bridge
```

## Contracts — `packages/contracts/src/index.ts`

| Type | Summary |
| --- | --- |
| `ProviderId` | `mock \| music-assistant \| spotify`; current UI always sends `music-assistant`. |
| `Track` | Provider ID, source URI, metadata, duration, and optional artwork. |
| `MoodSearchRequest` | Prompt, required mix size `10`, Gemini candidate count `20`. |
| `MoodTrackSuggestion` | Suggested title and artist, optional album and release year. |
| `MoodSearchResult` | Suggestion list, matched themes, optional mood summary and diagnostic. |
| `PrepareSessionRequest` | `moodPrompt`, provider ID, optional selected device ID. |
| `SessionSnapshot` | Prompt/summary, current track/number, status, device, timing and `queueRemainingMs`; no queue list. |
| `SessionQueueResponse` | Canonical shuffled queue, returned only by explicit reveal endpoint. |
| `SessionCommandRequest` | Session ID and `play \| pause \| stop \| reset`. |
| `MusicAssistantConnectRequest` | Server address, port and access token. |
| `MusicAssistantConnectionStatus` | Connection/server information and available players. |
| `MoodSearchDiagnostic` | Gemini model, exact prompts, response count and raw response; development only. |

## Frontend — `apps/web/src`

| File | Responsibility |
| --- | --- |
| `App.tsx` | Owns tabs, session/auth state, selected MA device, desktop mini-player state, API calls, session restore and one second playback polling. No provider selector; mood preparation pins MA. |
| `services/lynxApi.ts` | Typed HTTP requests, Supabase bearer token, Gemini settings headers and development diagnostic logging. |
| `services/supabase.ts` | Creates the browser Supabase client from public environment configuration. |
| `services/desktopSettings.ts` | Reads/saves secrets in browser storage or calls the narrow Electron preload bridge. |
| `views/MoodView.tsx` | Prompt editor, progress messages, ready/resume state and MA player selection. |
| `views/NowPlayingView.tsx` | Current art/metadata, transport buttons, progress, queue estimate, reset and on demand queue reveal. Desktop can switch to a compact artwork/control/progress-only mini-player. |
| `views/SettingsView.tsx` | Google sign in/out; expandable Gemini and MA settings; connection lifecycle and player selection. |
| `models/sessionViewModel.ts` | Formats current track progress, elapsed/remaining time and approximate whole queue time. |
| `components/PrimaryNavigation.tsx` | Three Metro pivot tabs: Mood, Now, Settings. |
| `components/BrandHeader.tsx` | SIDE A wordmark and desktop close/drag affordance. |
| `components/PlaybackIcon.tsx` | Metro style play, pause and stop marks. |
| `styles/*.css` | Phone first monochrome layout and screen styling. |

## API — `apps/api/src`

| File | Responsibility |
| --- | --- |
| `server.ts` | Fastify routes, optional Supabase auth, development/production response shaping, and SPA serving when production web or desktop mode is enabled. |
| `moodSearchService.ts` | Provider/model independent `MoodSearchService` interface and API key/model request configuration. |
| `geminiMoodSearchService.ts` | Makes one Gemini request; validates 20 unique suggestions and returns themes, summary, and diagnostics. |
| `mockSessionService.ts` | Currently named legacy session orchestrator; owns private queues, exact-ten enforcement, shuffle, commands, progression, Supabase persistence and artwork fallback. The UI flow resolves through MA; its `mock` branch simulates tracks for direct API callers. |
| `musicAssistantProvider.ts` | In process MA connection, catalogue search/resolution, player selection, single item playback and queue-state commands. |
| `albumArtworkService.ts` | Best effort MusicBrainz release search and Cover Art Archive image lookup, with cache/rate limiting. |
| `supabaseSessionStore.ts` | Validates user access tokens and accesses the user's row using their scoped Supabase client; no service role key. |

## API routes

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | API health status. |
| `GET /api/providers/music-assistant/status` | Read MA connection and players. |
| `POST /api/providers/music-assistant/connect` | Connect or reconnect using address, port and token. |
| `DELETE /api/providers/music-assistant/connection` | Clear the in process MA connection. |
| `POST /api/sessions/prepare` | Generate suggestions, resolve ten tracks and create a ready session. |
| `GET /api/sessions/active` | Restore authenticated user's current session. |
| `GET /api/sessions/:sessionId` | Read and refresh session state; drives MA progression during client polling. |
| `GET /api/sessions/:sessionId/queue` | Return the hidden order after user reveal. |
| `POST /api/sessions/:sessionId/artwork` | Resolve fallback artwork for a queue track. |
| `POST /api/sessions/:sessionId/commands` | Play, pause, stop or reset. |

All session routes accept optional Supabase bearer auth. Authenticated requests are validated against Supabase and are user scoped. Guest routes address the in memory session by ID.

## Persistence and secrets

`supabase/migrations/20261209160000_create_playback_sessions.sql` creates one `playback_sessions` row per user. It stores `session_id`, provider/status, prompt, the public snapshot, the private ten track queue, selected device ID and timing. RLS limits row access to `auth.uid() = user_id`. Guest state is only in the API process map; the browser stores its session ID.

Web mode stores the MA token and Gemini key in browser local storage. Electron stores those two secrets through `safeStorage`; the model, MA address/port, selected device, reconnect flag and session ID remain local browser data. The active MA connection is held in the local API process. Supabase URL and publishable key are public client configuration. `.env.local` and generated `apps/desktop/desktop-config.json` are gitignored.

## Request and playback flow

1. Mood submits the prompt, selected MA player, Gemini key and model. The UI cycles through progress copy while the single request runs; preparation progress is not streamed from the API.
2. `GeminiMoodSearchService` returns 20 ranked, distinct real song suggestions and a concise mood paraphrase.
3. `MockSessionService` sends each suggestion to Music Assistant search, scores playability and metadata fit, deduplicates MA URIs, and requires ten results. If there are fewer, preparation errors without a partial session.
4. LYNX shuffles once and stores the ordered ten tracks in the API session. Signed in sessions are also persisted in Supabase; guest sessions stay in process memory.
5. The API returns a `SessionSnapshot`, not the suggestion list or hidden queue. It includes current track and approximate remaining queue duration. Only the explicit queue endpoint exposes the order.
6. On start, LYNX sends the current MA URI to the selected player with replace semantics. MA streams the audio directly. Later tracks are sent one at a time as the API detects completion.
7. While playing, the frontend polls once per second. The API refreshes MA state/position and moves to the next queued URI when it detects completion. This means progression depends on a client continuing to poll.

## Electron shell — `apps/desktop`

| File | Responsibility |
| --- | --- |
| `main.cjs` | Starts Fastify on loopback port `43127`, creates a context isolated frameless window, opens HTTPS OAuth in the system browser, handles the `sidea://` callback, stores approved secrets with Electron `safeStorage`, manages the fixed-size always-on-top mini-player mode, and asks the API to stop active LYNX MA sessions before quitting. |
| `preload.cjs` | Exposes only named secret, OAuth callback, external HTTPS, window close, and mini-player toggle operations to the renderer. |
| `prepare.mjs` | Reads public Supabase configuration from local env files and writes the ignored desktop build configuration. |
| Root `package.json` | `build:web` builds the shared Vite frontend and Fastify API; `start:web` runs Fastify in production mode to serve both; `build:desktop` packages the same UI/API in a portable Windows executable; `desktop:dev` builds and launches Electron. `desktop:exe` remains an alias. |

The app's local API binds to `127.0.0.1`, not the LAN. Music Assistant must be reachable from the PC. On normal quit, the API attempts to stop active LYNX controlled MA players before closing. If MA/network is unavailable, shutdown cannot guarantee MA received the command. `build:web` creates both required builds; `start:web` runs Fastify to serve the Vite SPA and `/api` from the same origin. A web host must provide the Supabase public configuration and network access to MA.

## Data ownership and limits

- LYNX owns the full queue; MA receives only the current track.
- The normal snapshot excludes upcoming tracks; the explicit queue reveal returns the planned order.
- Signed in persistence enables session restore only through the same reachable API and a valid Supabase user. Supabase does not run the playback coordinator.
- If a browser closes, an MA item may continue, but the next track waits until a client polls again. Electron normal quit attempts to stop MA before exiting.
- Queue time is estimated from catalogue track durations and current position. Current track time comes from MA state when available.
- Prompt/response diagnostics are available only in development; production prepare responses omit them. Fastify redacts the Gemini key header.
- Request validation is hand written in Fastify routes; contracts are TypeScript types, not runtime schema validation.

## Implemented and planned

| Area | Status |
| --- | --- |
| React, TypeScript, Vite UI and Fastify API | Implemented |
| Shared UI/API source for web and desktop builds on `main` | Implemented |
| Gemini shortlist and mood summary | Implemented |
| MA catalogue resolution, exact ten and one shuffle | Implemented |
| Hidden backend queue, controls, progress and client polled progression | Implemented |
| Google OAuth and Supabase user scoped session persistence | Implemented |
| Windows Electron portable executable and quit shutdown flow | Implemented |
| WebSocket state updates / always running progression coordinator | Planned |
| Spotify adapter / additional provider UI | Planned |
| Docker Compose / PWA | Planned |
