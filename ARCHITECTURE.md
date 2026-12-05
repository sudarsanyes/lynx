# SIDE A / LYNX — Architecture Design

> **Current status:** The frontend sends mood prompts and the selected provider/device to Fastify. A deterministic local analyzer returns 20 suggestions. For Music Assistant, LYNX resolves ten playable tracks, shuffles once, and keeps the sequence in its private backend queue. MA receives only the current track URI; LYNX advances to the next item when that stream finishes. The mock provider simulates playback. SQLite and WebSocket events remain future work.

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
  class SettingsView {
    providerId: mock | music-assistant
    selectedDeviceId: string | null
    onProviderChange(providerId)
    onDeviceChange(deviceId)
  }
  class MockMoodSearchService {
    search(request): MoodSearchResult
    keywordGenreDecadeMatching()
  }
  class MockSessionService {
    prepare(request): PrepareSessionResponse
    get(sessionId): SessionSnapshot
    command(request): SessionCommandResponse
    private sessions: Map~id, queue + snapshot~
    shuffleOnce()
    resolveTenMusicAssistantTracks(candidates)
    advanceMockPlayback()
    refreshMusicAssistantQueueState()
  }
  class MusicAssistantProvider {
    resolveMusicAssistantCandidate(track)
    playMusicAssistantTrack(playerId, track)
    commandMusicAssistantQueue(playerId, command)
    getMusicAssistantQueueState(playerId)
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
  App --> SettingsView
  App --> LynxApiClient
  LynxApiClient ..> Contracts
  LynxApiClient --> LynxApi : HTTP JSON
  LynxApi --> MockSessionService
  MockSessionService --> MockMoodSearchService
  MockSessionService --> MusicAssistantProvider : selected source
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
| `MoodSearchRequest` | Internal curation input: `moodPrompt`, `requiredTrackCount: 10`, `candidateCount: 20`. |
| `MoodSearchResult` | Internal JSON result with 20 candidate `tracks` and `matchedThemes`; not returned to the browser. |
| `PrepareSessionRequest` | Public request: `moodPrompt`, `providerId`, optional `selectedDeviceId`. |
| `SessionSnapshot` | Public state: current track/number, total, status, position, device, timestamps; excludes queue. |
| `PrepareSessionResponse` | `{ session: SessionSnapshot }`. |
| `SessionCommandRequest / Response` | Session ID and `play \| pause \| stop \| reset`; response contains a nullable public snapshot. |
| `PlaybackDevice` | Provider-neutral device identity, name, optional model. |

## Frontend — `apps/web/src`

| Area | Responsibility / key functions |
| --- | --- |
| `App.tsx` | Owns active tab, selected source/player, public session snapshot, API errors, preparation/start/command handlers, and one-second polling while playing. |
| `services/lynxApi.ts` | Typed JSON calls to prepare, retrieve, and command session endpoints. |
| `views/MoodView.tsx` | Mood prompt, Ctrl+Enter submit, quirky preparation messages, ready/resume CTA, and API error feedback. |
| `views/NowPlayingView.tsx` | Current artwork and metadata, play/pause, stop, progress, and reset. |
| `views/SettingsView.tsx` | Selects playback source; configures MA connection and reports the selected MA player to `App`. |
| `models/sessionViewModel.ts` | `toNowPlayingViewModel(session)` maps snapshot metadata and derives progress percentage. |
| `components/PrimaryNavigation.tsx` | Metro-inspired Mood / Now / Settings pivot tabs. |

## Backend — `apps/api/src`

| Module | Responsibility / key functions |
| --- | --- |
| `server.ts` | Fastify routes: health, session prepare/get/commands, and MA connection/status/disconnect. |
| `mockMoodSearchService.ts` | Local mock mood analyzer implementing `MoodSearchService`; ranks the full fixture list by deterministic keyword, genre, decade, and stable tie-break rules. No model or network call. |
| `mockCatalogue.ts` | 40 supplied Tamil track fixtures; album-based artwork is generated locally and durations are simulated for playback. |
| `mockSessionService.ts` | Session orchestrator: resolves ten playable tracks, shuffles once, owns private LYNX queue, exposes snapshots, and advances tracks. Mock source advances by simulated durations; MA source reads current stream state and position. |
| `musicAssistantProvider.ts` | Holds the MA connection in API memory; searches candidates via `music/search`, maps MA URI/metadata, starts one URI at a time, controls the current stream, and reads its state/position. |

## Request and data flow

1. The mood form sends `{ moodPrompt, providerId, selectedDeviceId }` to `POST /api/sessions/prepare`.
2. `MockMoodSearchService` ranks the supplied 40-track collection and returns an internal `MoodSearchResult` shortlist.
3. If MA is selected, `MockSessionService` resolves candidates in ranked batches with MA `music/search` (`media_types: ["track"]`), mapping result URI, track metadata, duration, and artwork. It continues down the shortlist until it has ten unique playable matches or fails without creating a partial session. With mock selected, it uses ten local fixtures.
4. The session service shuffles the ten resolved tracks exactly once and stores the canonical sequence in a private in-memory map.
5. The API returns `{ session }`, containing only the current track and progress. The browser never receives the shortlist or LYNX queue.
6. On start, MA sessions send only the current URI to `player_queues/play_media` using `option: "replace"` and the selected player queue ID. MA streams that item. Play/pause/stop target the current stream; reset stops and clears it. Mock sessions continue using simulated progression.
7. While playing an MA session, the browser polls once per second and the backend reads the current stream's state and elapsed time. LYNX owns the track number and, when the current track finishes, sends the next URI from its private queue. MA never receives the ten-track sequence.

The service contract makes a future Gemini-backed search adapter replaceable without changing the session contract or UI. A real implementation should keep prompt interpretation/candidate selection behind `MoodSearchService`, and still pass all results through catalogue resolution, playability checks, and exact-ten validation.

## Current limits and next architecture steps

- The mock generator is deterministic rules, not an AI model; results come from local fixtures.
- Session queues live only in API process memory. Browser refresh can retain the displayed snapshot only for the lifetime of the React app; there is no session recovery endpoint/discovery flow after reload, and API restart clears sessions.
- Music Assistant streaming requires an active API-process connection and a selected available MA player; the user must reconnect in Settings after an API restart. Playback was not live-verified against the MA instance in this change.
- LYNX owns the canonical ten-track sequence. MA sees only the current stream; neither the MA queue nor the browser receives LYNX's upcoming tracks.
- Runtime contracts are TypeScript types; request schemas/validation are currently hand-written in the routes.
- SQLite session repository, WebSocket playback events, provider-neutral playback/device interfaces, MA and Spotify session adapters, Docker Compose, and PWA support are planned.
- v0.1 product rules remain: exactly ten distinct playable tracks, one shuffle, hidden queue, no skip/next/previous/replay, and no listening-history or feedback personalisation.
