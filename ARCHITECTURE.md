# SIDE A / LYNX — Architecture Design

> **Current status:** The frontend sends mood prompts to a Fastify API. The API uses a deterministic mock search service, then keeps a shuffled ten-track queue privately in memory. It returns only a public session snapshot. Playback is simulated; Music Assistant connection/device discovery is separate from mood sessions. SQLite, WebSockets, and real provider playback are future work.

## System map

```mermaid
classDiagram
  direction TB
  class App {
    activeView: ViewId
    session: SessionSnapshot | null
    prepareMood(request)
    startSession(sessionId)
    handleSessionCommand(request)
    pollPlayingSession()
  }
  class MoodView {
    mood: string
    preparationState: idle | preparing | ready
    preparedSessionId: string | null
    beginPreparation()
    CtrlEnter submits prompt
  }
  class NowPlayingView {
    session: SessionSnapshot | null
    playPauseStopReset()
  }
  class LynxApiClient {
    prepareSession(request)
    getSession(sessionId)
    sendSessionCommand(request)
  }
  class MockMoodSearchService {
    search(request): MoodSearchResult
    keywordGenreYearMatching()
  }
  class MockSessionService {
    prepare(request): PrepareSessionResponse
    get(sessionId): SessionSnapshot
    command(request): SessionCommandResponse
    private sessions: Map~id, queue + snapshot~
    shuffleOnce()
    advanceIfPlaying()
  }
  class MockCatalogue {
    mockCatalogue: Track[]
  }
  class NowPlayingViewModel {
    title: string
    artist: string
    album: string
    progressPercent: number
    toNowPlayingViewModel(session)
  }
  class Contracts {
    PrepareSessionRequest / Response
    MoodSearchRequest / Result
    SessionSnapshot
    SessionCommandRequest / Response
    Track / PlaybackDevice
  }
  App --> MoodView
  App --> NowPlayingView
  App --> LynxApiClient
  LynxApiClient ..> Contracts
  LynxApiClient --> LynxApi : HTTP JSON
  LynxApi --> MockSessionService
  MockSessionService --> MockMoodSearchService
  MockMoodSearchService --> MockCatalogue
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
| `MoodSearchRequest` | Internal curation input: `moodPrompt`, `requiredTrackCount`. |
| `MoodSearchResult` | Internal JSON result: candidate `tracks` and `matchedThemes`; not returned to the browser. |
| `PrepareSessionRequest` | Public request: `moodPrompt`, `providerId`. |
| `SessionSnapshot` | Public state: current track/number, total, status, position, device, timestamps; excludes queue. |
| `PrepareSessionResponse` | `{ session: SessionSnapshot }`. |
| `SessionCommandRequest / Response` | Session ID and `play \| pause \| stop \| reset`; response contains a nullable public snapshot. |
| `PlaybackDevice` | Provider-neutral device identity, name, optional model. |

## Frontend — `apps/web/src`

| Area | Responsibility / key functions |
| --- | --- |
| `App.tsx` | Owns active tab, public session snapshot, API errors, preparation/start/command handlers, and one-second polling while playing. |
| `services/lynxApi.ts` | Typed JSON calls to prepare, retrieve, and command session endpoints. |
| `views/MoodView.tsx` | Mood prompt, Ctrl+Enter submit, quirky preparation messages, ready/resume CTA, and API error feedback. |
| `views/NowPlayingView.tsx` | Current artwork and metadata, play/pause, stop, progress, and reset. |
| `views/SettingsView.tsx` | Mock / Music Assistant settings and separate MA connection/player discovery. |
| `models/sessionViewModel.ts` | `toNowPlayingViewModel(session)` maps snapshot metadata and derives progress percentage. |
| `components/PrimaryNavigation.tsx` | Metro-inspired Mood / Now / Settings pivot tabs. |

## Backend — `apps/api/src`

| Module | Responsibility / key functions |
| --- | --- |
| `server.ts` | Fastify routes: `GET /api/health`, `POST /api/sessions/prepare`, `GET /api/sessions/:sessionId`, `POST /api/sessions/:sessionId/commands`, plus MA connection routes. |
| `mockMoodSearchService.ts` | `MoodSearchService` interface and deterministic keyword, genre, year, and stable tie-break mock implementation. No model or network call. |
| `mockCatalogue.ts` | Server-side track fixtures. |
| `mockSessionService.ts` | Validates mock provider, requires ten distinct playable tracks, shuffles once, owns private queue, returns only snapshots, and simulates track progression/completion. |
| `musicAssistantProvider.ts` | Separate MA connection check and player discovery; not used by mood curation or session playback. |

## Request and data flow

1. The mood form sends `{ moodPrompt, providerId: "mock" }` to `POST /api/sessions/prepare`.
2. `MockSessionService` calls the `MoodSearchService` boundary with a required count of ten.
3. `MockMoodSearchService` ranks local fixture tracks using prompt keywords, genre/year rules, and deterministic tie-breaks. It returns an internal `MoodSearchResult` JSON object.
4. The session service verifies ten distinct playable tracks, shuffles exactly once, and stores the complete queue in a private in-memory map.
5. The API returns `{ session }`, containing only the current track and progress. The browser never gets the queue or candidate result.
6. Play, pause, stop, reset, and session retrieval use HTTP JSON endpoints. While playing, the browser polls once per second; the backend advances tracks according to simulated durations.

The service contract makes a future Gemini-backed search adapter replaceable without changing the session contract or UI. A real implementation should keep prompt interpretation/candidate selection behind `MoodSearchService`, and still pass all results through catalogue resolution, playability checks, and exact-ten validation.

## Current limits and next architecture steps

- The mock generator is deterministic rules, not an AI model; results come from local fixtures.
- Session queues live only in API process memory. Browser refresh can retain the displayed snapshot only for the lifetime of the React app; there is no session recovery endpoint/discovery flow after reload, and API restart clears sessions.
- Simulated playback has no audio stream. The configured MA connection and discovered players do not affect mood sessions.
- Runtime contracts are TypeScript types; request schemas/validation are currently hand-written in the routes.
- SQLite session repository, WebSocket playback events, provider-neutral playback/device interfaces, MA and Spotify session adapters, Docker Compose, and PWA support are planned.
- v0.1 product rules remain: exactly ten distinct playable tracks, one shuffle, hidden queue, no skip/next/previous/replay, and no listening-history or feedback personalisation.
