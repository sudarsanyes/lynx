# SIDE A / LYNX — Architecture Design

> **Current status:** The phone-first React app sends mood prompts and provider/device selection to Fastify. Gemini returns 20 song suggestions plus a short mood summary in one request. For Music Assistant, LYNX searches all 20 in the MA catalogue, scores playable results by metadata fit, deduplicates them, selects the best ten, shuffles once, and keeps the sequence in its private queue. MA receives only the current track URI. Google sign-in uses Supabase Auth; signed-in users' session snapshot and private queue persist in Supabase Postgres under an owner-only RLS policy, and the API restores that state for the authenticated user. Guests remain in API memory. WebSocket events and an always-on playback coordinator remain future work.

## Playback boundary — finalized product decision

SIDE A / LYNX is a **music selector and playback controller only**. It will never receive, decode, proxy, relay, or store audio streams. It uses a provider API to resolve/select tracks and a player, then issues playback commands; the selected provider streams audio directly to that player. The app displays track metadata and playback state only.

**Implemented:** the Fastify backend connects to Music Assistant, searches its catalogue, selects the requested MA player, and sends MA API commands for playback. Music Assistant delivers audio to the selected player. The mock provider simulates playback and handles no audio. **Not implemented:** Spotify integration. The browser does not call MA directly; it calls the LYNX API, which makes the provider calls.

## Identity and session sharing — agreed target

- **No signup:** browser/API-process-scoped access. The browser keeps the session ID in localStorage; the LYNX API keeps the queue/snapshot in process memory. Other browsers/devices have no session discovery or control path.
- **Google SSO:** Supabase Auth authenticates the listener. Supabase Postgres stores one current playback session per Supabase user ID, including the hidden queue. RLS and API token verification enforce ownership. Any SIDE A client signed in as the same user can load and control that session through the same reachable LYNX API. No separate SIDE A username/password flow is planned.
- **Credential handling:** MA credentials and Supabase server secrets stay server-side; never include service secrets in the browser bundle.

Google OAuth and Supabase Auth are implemented. The database migration is `supabase/migrations/20261209160000_create_playback_sessions.sql`. Authenticated requests carry the Supabase access token to Fastify; the API validates it and uses the caller-scoped Supabase client so RLS applies. Signed-in session state is durable across browser refreshes and API restarts. Session restoration still requires the same API deployment to be reachable, and MA playback control requires that API process to reconnect to MA. An always-on worker that advances playback without a browser request remains future work.

## System map

```mermaid
classDiagram
  direction TB
  class App {
    activeView: ViewId
    providerId: mock | music-assistant
    selectedDeviceId: string | null
    session: SessionSnapshot | null
    authSession: Supabase Session | null
    authReady: boolean
    musicAssistantConnection: MusicAssistantConnectionStatus
    actionError: string | null
    restoreSavedSession()
    prepareMood(request)
    startSession(sessionId)
    handleSessionCommand(request)
    changeProvider(nextProviderId)
    changeDevice(nextDeviceId)
    useEffects: auth / guest-or-user restore / polling
  }
  class MoodView {
    mood: string
    preparationState: idle | preparing | ready
    preparedSessionId: string | null
    beginPreparation()
    Enter / CtrlEnter submits prompt
    focusMoodPrompt()
    handleMoodTitleKeyDown(event)
    activateReadyAction()
    MA-only device picker
    animated four-step progress
    ready / resume action
  }
  class NowPlayingView {
    session: SessionSnapshot | null
    revealedQueue: SessionQueueResponse | null
    title tap: fetch / toggle queue
    list tap: hide queue
    play / pause / stop / reset
    current-track elapsed / remaining
    approximate queue time remaining
  }
  class LynxApiModule {
    prepareSession(request)
    getSession(sessionId, accessToken?)
    getSessionQueue(sessionId, accessToken?)
    findSessionTrackArtwork(sessionId, providerTrackId, accessToken?)
    getActiveSession(accessToken)
    sendSessionCommand(request, accessToken?)
  }
  class SettingsView {
    providerId: mock | music-assistant
    serverAddress / port / accessToken
    connection status / player list
    Google sign-in / sign-out
    localStorage: MA config + reconnect flag
    connectToProvider()
    restoreConnection()
    clearSavedToken()
    disconnectProvider()
  }
  class FastifyRoutes {
    GET health / MA status / active session / session / revealed queue
    POST session artwork lookup
    POST MA connect / prepare / command
    validates optional Supabase bearer token
    DELETE MA connection
  }
  class MoodSearchService {
    search(request): MoodSearchResult
  }
  class GeminiMoodSearchService {
    search(request): MoodSearchResult
    return 20 title / artist / album suggestions
    return short moodSummary in same response
    validate distinct candidate count
  }
  class SessionSnapshot {
    moodPrompt: string
    moodSummary?: string
    status: SessionStatus
    currentTrack: Track | null
    currentTrackNumber / totalTracks
    positionMs / queueRemainingMs
    selectedDevice / timestamps
  }
  class MockSessionService {
    prepare(request): PrepareSessionResponse
    get(sessionId): SessionSnapshot
    command(request): SessionCommandResponse
    private sessions: Map~id, queue + snapshot~
    restoreStoredSession(owner, sessionId)
    getActive(owner)
    getQueue(sessionId, owner?): SessionQueueResponse
    findArtworkFallback(sessionId, providerTrackId, owner?): SessionArtworkResponse
    persistIfOwned(session, owner)
    deleteStoredSession(sessionId, owner)
    withQueueRemaining(session)
    advanceIfPlaying(session, now)
    refreshMusicAssistantState(session)
    resolveAllMusicAssistantSuggestions(suggestions): search all 20; rank and select best ten
  }
  class AlbumArtworkService {
    findAlbumArtwork(track): string | null
    MusicBrainz release search by album + artist
    Cover Art Archive front image URL
    process cache + rate-limited lookup
  }
  class SupabaseSessionStore {
    authenticateSessionOwner(accessToken)
    savePlaybackSession(owner, queue, snapshot)
    loadPlaybackSession(owner, sessionId?)
    deletePlaybackSession(owner)
  }
  class PlaybackSessionsTable {
    user_id: uuid primary key
    session_id / provider_id / mood_prompt / status
    snapshot: jsonb
    queue: jsonb (ten Track objects)
    selected_device_id / timestamps
    RLS: auth.uid() = user_id
  }
  class MAProviderModule {
    connectToMusicAssistant(config)
    getMusicAssistantStatus()
    disconnectMusicAssistant()
    resolveMusicAssistantCandidate(suggestion)
    playMusicAssistantTrack(playerId, track)
    commandMusicAssistantQueue(playerId, command)
    getMusicAssistantQueueState(playerId): state / elapsed / current URI
  }
  class SessionQueueResponse {
    sessionId: string
    tracks: Track[10]
  }
  class NowPlayingViewModel {
    title: string
    artist: string
    album: string
    progressPercent: number
    elapsedTime / remainingTime
    queueRemainingMessage
    toNowPlayingViewModel(session)
  }
  class Contracts {
    mood prompt / mood summary / session types
    preparation / provider / track types
    MA connection / player types
  }
  class MusicAssistantCatalogue {
    search(title, artist): MusicAssistantTrack[]
    resolved by MAProviderModule
  }
  class PrimaryNavigation {
    Mood / Now / Settings pivot
  }
  class BrandHeader
  class PlaybackIcon
  App --> MoodView
  App --> NowPlayingView
  App --> SettingsView
  App --> LynxApiModule
  App --> PrimaryNavigation
  App --> BrandHeader
  App --> SessionSnapshot : current mood / playback state
  NowPlayingView --> PlaybackIcon
  LynxApiModule ..> Contracts
  SettingsView ..> Contracts
  FastifyRoutes --> MockSessionService
  FastifyRoutes --> SupabaseSessionStore : token validation
  MockSessionService --> SupabaseSessionStore : signed-in state
  SupabaseSessionStore --> PlaybackSessionsTable : RLS-scoped row
  FastifyRoutes --> MAProviderModule
  FastifyRoutes ..> Contracts
  MockSessionService --> AlbumArtworkService : fallback lookup
  MockSessionService --> GeminiMoodSearchService
  GeminiMoodSearchService ..|> MoodSearchService
  MockSessionService --> MAProviderModule : selected source
  MAProviderModule --> MusicAssistantCatalogue : search every suggestion
  GeminiMoodSearchService ..> Contracts
  MockSessionService ..> Contracts
  NowPlayingView --> NowPlayingViewModel
  NowPlayingView --> LynxApiModule : on title tap
```

## Contracts — `packages/contracts/src/index.ts`

| Type | Key properties / purpose |
| --- | --- |
| `ProviderId` | `mock \| music-assistant \| spotify`; provider identity. |
| `SessionTrackCount` | Literal `10`; required mix size. |
| `Track` | Provider-neutral track IDs, title, artist, album, duration, optional tags and artwork. |
| `MoodSearchRequest` | Internal curation input: `moodPrompt`, `requiredTrackCount: 10`, `candidateCount: 20`. |
| `MoodTrackSuggestion` | Gemini song suggestion with title, artist, and optional album/year; resolved by the selected provider. |
| `MoodSearchResult` | Internal result with 20 `suggestions`, matched themes, a concise Gemini `moodSummary`, and development diagnostics; the diagnostic is not returned in production. |
| `PrepareSessionRequest` | Public request: `moodPrompt`, `providerId`, optional `selectedDeviceId`. |
| `SessionSnapshot` | Public state: original `moodPrompt`, optional short `moodSummary`, current track/number, total, status, position, device, timestamps, and aggregate `queueRemainingMs`; excludes upcoming tracks and queue contents. |
| `SessionQueueResponse` | On-demand response `{ sessionId, tracks }` containing the canonical ten-track order after the user taps the Now Playing title. |
| `SessionArtworkResponse` | `{ artworkUrl }` best-effort public cover lookup response for a track already in that session queue. |
| `PrepareSessionResponse` | `{ session: SessionSnapshot, debug? }`; Gemini prompt/response diagnostic is development-only and omitted in production. |
| `SessionCommandRequest / Response` | Session ID and `play \| pause \| stop \| reset`; response contains a nullable public snapshot. |
| `PlaybackDevice` | Provider-neutral device identity, name, optional model. |
| `MusicAssistantConnectRequest` | MA server address, port, and access token sent from browser to API on connect/reconnect. |
| `MusicAssistantConnectionStatus` | Disconnected flag or connected server metadata and available/unavailable players. |
| `MusicAssistantPlayer` | MA player ID, display name, availability, and optional playback state. |
| `SessionPreparationProgress` | UI phase, resolved-track count, and required count; MoodView advances through four quirky client-side progress labels while preparation is pending. |

## Frontend — `apps/web/src`

| Area | Responsibility / key functions |
| --- | --- |
| `App.tsx` | Owns active tab, auth state, provider/player, API-backed session and MA status; restores the signed-in user's active session from the API/Supabase or a guest session by local ID; attaches the access token to signed-in API calls; polls a playing session once per second. |
| `services/lynxApi.ts` | Typed HTTP JSON calls to prepare, retrieve, reveal queue, look up fallback artwork, restore active sessions, and send commands; adds an optional Supabase bearer token, parses API errors, and prints Gemini prompt/response diagnostics to the console in development. |
| `views/MoodView.tsx` | Focus-aware prompt watermark and auto-sizing input; heading click/keyboard focuses prompt; Enter/Ctrl+Enter submits; MA-only device picker; four cycling preparation messages; ready/resume action; displays the session's short mood summary with “is playing” while active. |
| `views/NowPlayingView.tsx` | Current art/metadata, controls, progress and queue-time estimate; asynchronously requests catalogue artwork for missing, generated, or failed provider art; uses the SIDE A cassette icon as the final fallback; title tap toggles the hidden order. |
| `views/SettingsView.tsx` | Provider selection and MA address/port/token configuration; saves token/config locally; masks token, clears it, connects/disconnects, restores connection on load unless auto-reconnect was disabled, and reports MA players/status upward. |
| `models/sessionViewModel.ts` | `toNowPlayingViewModel(session)` clamps playback values, formats elapsed/remaining time, derives progress and approximate queue-time message. |
| `components/PrimaryNavigation.tsx` | Metro-inspired Mood / Now / Settings pivot tabs. |
| `components/BrandHeader.tsx` | SIDE A wordmark. |
| `components/PlaybackIcon.tsx` | Metro-style play, pause, and stop icons. |
| `styles/*.css` | Black monochrome UI, phone-first shell (fills available width up to 430px), safe-area spacing, and view-specific layouts. |

## Backend — `apps/api/src`

| Module | Responsibility / key functions |
| --- | --- |
| `server.ts` | Creates Fastify and service instances; validates optional Supabase bearer tokens; exposes health, MA, prepare, active-session, get, on-demand queue reveal, artwork lookup, and command routes. Guest routes remain available without auth. |
| `moodSearchService.ts` | Provider-neutral `MoodSearchService.search(request)` boundary for mood-to-candidate curation. |
| `geminiMoodSearchService.ts` | Sends the mood prompt to Gemini once, validates 20 distinct title/artist suggestions, and returns matched themes, a short mood summary, plus development diagnostics. |
| `mockSessionService.ts` | Session orchestrator: Gemini shortlist, search all 20 suggestions through MA, rank and deduplicate playable matches or simulate ten suggestions, select the best ten, one shuffle, private queue, snapshot/progression; persists owner sessions through Supabase and keeps guest sessions in memory. |
| `supabaseSessionStore.ts` | Verifies Supabase access tokens and saves, loads, or deletes one current session per user through the caller-scoped Supabase client; no service-role key is used. |
| `musicAssistantProvider.ts` | Module-level connection state; validates endpoint, reads server info/players, searches/maps playable MA tracks and artwork, starts one URI at a time, sends queue commands, and reads playback state. |
| `albumArtworkService.ts` | Best-effort MusicBrainz release search by exact album and artist, then Cover Art Archive front-cover URL; caches hits/misses and rate-limits catalogue queries. |

## Request and data flow

1. The mood form sends `{ moodPrompt, providerId, selectedDeviceId }` to `POST /api/sessions/prepare`. While the request is pending, MoodView cycles through four display messages every 700ms; the API does not stream preparation progress events.
2. `GeminiMoodSearchService` interprets the prompt and returns 20 distinct title/artist/album suggestions plus a concise 3–7 word mood summary in one `MoodSearchResult` call.
3. If MA is selected, `MockSessionService` searches all 20 suggestions in batches through MA `music/search` (`media_types: ["track"]`), scores playable results by title, artist, album, and year fit, then deduplicates by MA URI. LYNX keeps the ten highest-scoring unique playable matches or fails without creating a partial session. With mock selected, it simulates the first ten Gemini suggestions without a local fixture catalogue.
4. The session service shuffles the ten resolved tracks exactly once and stores the canonical sequence in a private backend queue. For signed-in users, it upserts the full queue and snapshot to that user's Supabase row; guests keep it in API process memory.
5. The API returns `{ session }`, containing the original mood prompt, its short Gemini summary, current track and progress, plus aggregate `queueRemainingMs` (unplayed part of the current track and later tracks). Mood shows the summary with “is playing” when the session is active, while retaining the original prompt in session state. The browser never receives the shortlist or queue in ordinary snapshots. Signed-in calls include a Supabase bearer token; the API validates the user and loads the active session under RLS. Guest clients restore by session ID while the API retains its in-memory session. Tapping the Now Playing title explicitly calls `GET /api/sessions/:sessionId/queue` and reveals the stored order; tapping the title again or the revealed list hides it.
6. On start, the LYNX API sends only the current URI to `player_queues/play_media` using `option: "replace"` and the selected player queue ID. MA streams that item directly to the selected MA player; audio does not pass through LYNX. Play/pause/stop target the current stream; reset stops and clears it. Mock sessions continue using simulated progression.
7. While playing an MA session, the browser polls once per second and the backend reads the current stream's state, elapsed time, and current media URI. If MA reports a different URI from LYNX's private lineup, LYNX updates the public track number and metadata; if MA reports idle at track completion, LYNX starts the next URI. MA never receives the ten-track sequence.

Gemini is isolated behind `MoodSearchService`; replacing the model does not change the session contract or UI. A single Gemini response returns real-world song suggestions and the concise summary used by Mood, avoiding a separate summary request. Music Assistant is the catalogue resolver, and all results still pass playability checks and exact-ten validation. The API returns raw prompt/response diagnostics only in development; the browser console presents them for debugging. The Gemini key and model are server environment settings, and the API key is never sent to the browser.

## Hosting topology and deployment status

- `vercel.json` builds the Vite web workspace from the monorepo root and rewrites `/api/health`, `/api/providers/*`, and `/api/sessions/*` to the root `api/relay.js` function. That function forwards requests to `LYNX_API_ORIGIN` and adds the server-side `LYNX_PROXY_TOKEN`.
- Fastify rejects direct API calls without that shared secret when configured. The secret is configured only on Vercel's server function and the persistent API host; it is never sent to the browser.
- The persistent Fastify service must run on a host that can reach Music Assistant's private home-network address. It needs a stable HTTPS endpoint or tunnel for Vercel; Vercel itself cannot route directly to `192.168.x.x`.
- The API keeps the MA connection and guest session queue in process memory, so the stateful Fastify service must remain persistent. Hosting it only as independent Vercel function instances would make those features unreliable.
- Before making the site public, configure deployment access protection or API rate limits. The proxy secret protects the API origin, but does not prevent visitors from calling the public Vercel proxy.
- The repository is prepared for this split deployment, but the Vercel project, API endpoint, and matching secrets still need configuration; no hosted deployment is active yet.

## Current limits and next architecture steps

- Gemini generates song suggestions without a fixture catalogue; Music Assistant must be connected to resolve its suggestions. The server needs a Gemini API key for mood preparation.
- Signed-in sessions persist in Supabase per user, including the hidden queue; guest sessions live only in API process memory and are lost on API restart. API availability is still required for all playback control. A client on another device must reach the same API. The API must reconnect to MA to control an existing MA stream.
- MA playback is not tied to the browser's audio lifecycle: closing the tab stops its polling, but the current MA stream can continue. Because track advancement currently happens during session polling, the next item may not start until a client polls again. Persisted state makes the session discoverable to another signed-in client, but automatic advancement without a connected client requires a future always-on playback coordinator.
- The browser stores the MA server address, port, and access token in localStorage. The token is masked in Settings and can be cleared there. On app load the UI attempts to reconnect if the API reports MA disconnected. The active MA connection itself remains in API process memory.
- Music Assistant streaming requires a reachable MA server and an available selected MA player. Track position is polled from MA; whole-queue remaining time is an estimate based on LYNX's private track durations and current position.
- LYNX owns the canonical ten-track sequence. MA sees only the current stream. The browser receives upcoming tracks only after the explicit Now Playing queue-reveal request.
- Runtime contracts are TypeScript types; request schemas/validation are currently hand-written in the routes.
- Google/Supabase Auth and Postgres session persistence are implemented. WebSocket playback events, a background progression coordinator, provider-neutral playback/device interfaces, Spotify adapter, Docker Compose, and PWA support remain planned.
- v0.1 product rules remain: exactly ten distinct playable tracks, one shuffle, queue hidden by default with an intentional title-tap reveal, no skip/next/previous/replay, and no listening-history or feedback personalisation.
