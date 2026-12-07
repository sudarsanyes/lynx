# SIDE A / LYNX — Architecture Design

> **Current status:** The phone-first React app sends mood prompts and provider/device selection to Fastify. A deterministic local analyzer returns 20 suggestions. For Music Assistant, LYNX resolves ten playable tracks, shuffles once, and keeps the sequence in its private backend queue. MA receives only the current track URI; LYNX advances to the next item when that stream finishes. The mock provider simulates playback. The browser stores connection settings and the active session ID locally; a refresh restores the session while the API process is still running. Google SSO, Supabase Auth/Postgres, and WebSocket events remain future work.

## Playback boundary — finalized product decision

SIDE A / LYNX is a **music selector and playback controller only**. It will never receive, decode, proxy, relay, or store audio streams. It uses a provider API to resolve/select tracks and a player, then issues playback commands; the selected provider streams audio directly to that player. The app displays track metadata and playback state only.

**Implemented:** the Fastify backend connects to Music Assistant, searches its catalogue, selects the requested MA player, and sends MA API commands for playback. Music Assistant delivers audio to the selected player. The mock provider simulates playback and handles no audio. **Not implemented:** Spotify integration. The browser does not call MA directly; it calls the LYNX API, which makes the provider calls.

## Identity and session sharing — agreed target

- **No signup:** browser-scoped access. The browser keeps the session ID in localStorage; the LYNX API keeps the queue/snapshot in process memory. Other browsers/devices have no session discovery or control path.
- **Google SSO:** Supabase Auth authenticates the listener; Supabase Postgres stores durable sessions linked to the Supabase user ID. An always-running LYNX playback coordinator owns progression independently of open browser tabs. Any SIDE A instance authenticated as the same user can load and control that user's session. No separate SIDE A username/password flow is planned.
- **Credential handling:** MA credentials and Supabase server secrets stay server-side; never include service secrets in the browser bundle.

This is the agreed target, not implemented. Google SSO, Supabase Auth, and Supabase Postgres session storage remain future work.

## System map

```mermaid
classDiagram
  direction TB
  class App {
    activeView: ViewId
    providerId: mock | music-assistant
    selectedDeviceId: string | null
    session: SessionSnapshot | null
    musicAssistantConnection: MusicAssistantConnectionStatus
    actionError: string | null
    restoreSavedSession()
    prepareMood(request)
    startSession(sessionId)
    handleSessionCommand(request)
    changeProvider(nextProviderId)
    changeDevice(nextDeviceId)
    useEffects: persistence / restore / polling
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
    play / pause / stop / reset
    current-track elapsed / remaining
    approximate queue time remaining
  }
  class LynxApiModule {
    prepareSession(request)
    getSession(sessionId)
    sendSessionCommand(request)
  }
  class SettingsView {
    providerId: mock | music-assistant
    serverAddress / port / accessToken
    connection status / player list
    localStorage: MA config + reconnect flag
    connectToProvider()
    restoreConnection()
    clearSavedToken()
    disconnectProvider()
  }
  class FastifyRoutes {
    GET health / MA status / session
    POST MA connect / prepare / command
    DELETE MA connection
  }
  class MoodSearchService {
    search(request): MoodSearchResult
  }
  class MockMoodSearchService {
    deterministic keyword / theme ranking
    stable tie-break by prompt and track ID
  }
  class MockSessionService {
    prepare(request): PrepareSessionResponse
    get(sessionId): SessionSnapshot
    command(request): SessionCommandResponse
    private sessions: Map~id, queue + snapshot~
    withQueueRemaining(session)
    advanceIfPlaying(session, now)
    refreshMusicAssistantState(session)
    resolveTenMusicAssistantTracks(candidates)
  }
  class MAProviderModule {
    connectToMusicAssistant(config)
    getMusicAssistantStatus()
    disconnectMusicAssistant()
    resolveMusicAssistantCandidate(track)
    playMusicAssistantTrack(playerId, track)
    commandMusicAssistantQueue(playerId, command)
    getMusicAssistantQueueState(playerId): state / elapsed / current URI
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
    session / preparation / track types
    MA connection / player types
  }
  class CatalogueFixtures {
    mockCatalogue: Track[40]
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
  NowPlayingView --> PlaybackIcon
  LynxApiModule ..> Contracts
  SettingsView ..> Contracts
  FastifyRoutes --> MockSessionService
  FastifyRoutes --> MAProviderModule
  FastifyRoutes ..> Contracts
  MockSessionService --> MockMoodSearchService
  MockMoodSearchService ..|> MoodSearchService
  MockSessionService --> MAProviderModule : selected source
  MockMoodSearchService --> CatalogueFixtures
  MockMoodSearchService ..> Contracts
  MockSessionService ..> Contracts
  NowPlayingView --> NowPlayingViewModel
```

## Contracts — `packages/contracts/src/index.ts`

| Type | Key properties / purpose |
| --- | --- |
| `ProviderId` | `mock \| music-assistant \| spotify`; provider identity. |
| `SessionTrackCount` | Literal `10`; required mix size. |
| `Track` | Provider-neutral track IDs, title, artist, album, duration, optional tags and artwork. |
| `MoodSearchRequest` | Internal curation input: `moodPrompt`, `requiredTrackCount: 10`, `candidateCount: 20`. |
| `MoodSearchResult` | Internal JSON result with 20 candidate `tracks` and `matchedThemes`; not returned to the browser. |
| `PrepareSessionRequest` | Public request: `moodPrompt`, `providerId`, optional `selectedDeviceId`. |
| `SessionSnapshot` | Public state: current track/number, total, status, position, device, timestamps, and aggregate `queueRemainingMs`; excludes upcoming tracks and queue contents. |
| `PrepareSessionResponse` | `{ session: SessionSnapshot }`. |
| `SessionCommandRequest / Response` | Session ID and `play \| pause \| stop \| reset`; response contains a nullable public snapshot. |
| `PlaybackDevice` | Provider-neutral device identity, name, optional model. |
| `MusicAssistantConnectRequest` | MA server address, port, and access token sent from browser to API on connect/reconnect. |
| `MusicAssistantConnectionStatus` | Disconnected flag or connected server metadata and available/unavailable players. |
| `MusicAssistantPlayer` | MA player ID, display name, availability, and optional playback state. |
| `SessionPreparationProgress` | UI phase, resolved-track count, and required count; MoodView advances through four quirky client-side progress labels while preparation is pending. |

## Frontend — `apps/web/src`

| Area | Responsibility / key functions |
| --- | --- |
| `App.tsx` | Owns active tab, provider/player, API-backed session and MA status; stores provider/player/session ID in localStorage; restores a saved session every five seconds until found/404; handles prepare/playback commands and polls a playing session once per second. |
| `services/lynxApi.ts` | Typed HTTP JSON calls to prepare, retrieve, and command session endpoints; parses API error messages. |
| `views/MoodView.tsx` | Focus-aware prompt watermark and auto-sizing input; heading click/keyboard focuses prompt; Enter/Ctrl+Enter submits; MA-only device picker; four cycling preparation messages; ready/resume action. |
| `views/NowPlayingView.tsx` | Current art/metadata, play/pause/stop/reset controls, current-track elapsed/remaining progress, queue-time estimate, empty state, and error message. |
| `views/SettingsView.tsx` | Provider selection and MA address/port/token configuration; saves token/config locally; masks token, clears it, connects/disconnects, restores connection on load unless auto-reconnect was disabled, and reports MA players/status upward. |
| `models/sessionViewModel.ts` | `toNowPlayingViewModel(session)` clamps playback values, formats elapsed/remaining time, derives progress and approximate queue-time message. |
| `components/PrimaryNavigation.tsx` | Metro-inspired Mood / Now / Settings pivot tabs. |
| `components/BrandHeader.tsx` | SIDE A wordmark. |
| `components/PlaybackIcon.tsx` | Metro-style play, pause, and stop icons. |
| `styles/*.css` | Black monochrome UI, phone-first shell (fills available width up to 430px), safe-area spacing, and view-specific layouts. |

## Backend — `apps/api/src`

| Module | Responsibility / key functions |
| --- | --- |
| `server.ts` | Creates Fastify and the in-memory service instances; health, MA connect/status/disconnect, session prepare/get/command routes; validates request fields and maps service failures to HTTP responses. |
| `mockMoodSearchService.ts` | Declares `MoodSearchService` interface and local deterministic analyzer; ranks the fixture list by prompt terms and mood/theme rules, with a stable prompt/track-ID tie-break; no model or network call. |
| `mockCatalogue.ts` | 40 supplied Tamil track fixtures with metadata, artwork, genre/language/year, and durations. |
| `mockSessionService.ts` | Session orchestrator: analyzer shortlist, MA candidate resolution or mock selection, exact-ten enforcement, one shuffle, private in-memory queue, public snapshot creation, aggregate remaining-time calculation, simulated progression and MA state polling. Syncs the current snapshot when MA reports a queue item from LYNX's lineup. |
| `musicAssistantProvider.ts` | Module-level connection state held in API memory; validates endpoint, reads server info and players, searches/maps playable MA tracks, starts one URI at a time, sends player-queue commands, and reads current queue state, position, and current media URI. |

## Request and data flow

1. The mood form sends `{ moodPrompt, providerId, selectedDeviceId }` to `POST /api/sessions/prepare`. While the request is pending, MoodView cycles through four display messages every 700ms; the API does not stream preparation progress events.
2. `MockMoodSearchService` ranks the supplied 40-track collection and returns an internal `MoodSearchResult` shortlist.
3. If MA is selected, `MockSessionService` resolves candidates in ranked batches with MA `music/search` (`media_types: ["track"]`), mapping result URI, track metadata, duration, and artwork. It continues down the shortlist until it has ten unique playable matches or fails without creating a partial session. With mock selected, it uses ten local fixtures.
4. The session service shuffles the ten resolved tracks exactly once and stores the canonical sequence in a private in-memory map.
5. The API returns `{ session }`, containing current track and progress plus aggregate `queueRemainingMs` (unplayed part of the current track and later tracks). The browser never receives the shortlist or LYNX queue. `App` stores only the session ID and retries the session GET every five seconds after load until it succeeds or returns 404; restoring can work only while the API retains its in-memory session.
6. On start, the LYNX API sends only the current URI to `player_queues/play_media` using `option: "replace"` and the selected player queue ID. MA streams that item directly to the selected MA player; audio does not pass through LYNX. Play/pause/stop target the current stream; reset stops and clears it. Mock sessions continue using simulated progression.
7. While playing an MA session, the browser polls once per second and the backend reads the current stream's state, elapsed time, and current media URI. If MA reports a different URI from LYNX's private lineup, LYNX updates the public track number and metadata; if MA reports idle at track completion, LYNX starts the next URI. MA never receives the ten-track sequence.

The service contract makes a future Gemini-backed search adapter replaceable without changing the session contract or UI. A real implementation should keep prompt interpretation/candidate selection behind `MoodSearchService`, and still pass all results through catalogue resolution, playability checks, and exact-ten validation.

## Current limits and next architecture steps

- The mock generator is deterministic rules, not an AI model; results come from local fixtures.
- Session queues live only in API process memory. Browser refresh restores the active session by its locally saved ID while that API process remains alive; an API restart clears the session and its queue.
- MA playback is not tied to the browser's audio lifecycle: closing the tab stops its polling, but the current MA stream can continue. Because track advancement currently happens during session polling, the next item may not start until a client polls again. A different browser/device cannot discover the saved session ID. The agreed signed-in target is for the backend coordinator to continue the shared session independently of browser lifetime; that always-running coordinator is not implemented yet.
- The browser stores the MA server address, port, and access token in localStorage. The token is masked in Settings and can be cleared there. On app load the UI attempts to reconnect if the API reports MA disconnected. The active MA connection itself remains in API process memory.
- Music Assistant streaming requires a reachable MA server and an available selected MA player. Track position is polled from MA; whole-queue remaining time is an estimate based on LYNX's private track durations and current position.
- LYNX owns the canonical ten-track sequence. MA sees only the current stream; neither the MA queue nor the browser receives LYNX's upcoming tracks.
- Runtime contracts are TypeScript types; request schemas/validation are currently hand-written in the routes.
- Google SSO, Supabase Auth and Postgres session storage, WebSocket playback events, provider-neutral playback/device interfaces, Spotify adapter, Docker Compose, and PWA support are planned.
- v0.1 product rules remain: exactly ten distinct playable tracks, one shuffle, hidden queue, no skip/next/previous/replay, and no listening-history or feedback personalisation.
