# SIDE A / LYNX — Architecture Design

> **Status:** This describes the current code. The React UI and in-memory mock session flow exist; the API currently exposes only health. Provider integration, queue preparation, persistence, real playback, and live events are planned.

## System map

```mermaid
classDiagram
  direction TB
  class App {
    activeView: ViewId
    session: SessionSnapshot | null
    moodResetVersion: number
    openPreparedSession(request)
    handleSessionCommand(request)
  }
  class MoodView {
    mood: string
    preparationState: idle | preparing | ready
    progress: SessionPreparationProgress | null
    submitMood(event)
    openSession()
  }
  class NowPlayingView {
    session: SessionSnapshot | null
    onCommand(request)
    sendCommand(command)
  }
  class SettingsView {
    provider: mock | music-assistant
  }
  class MockSessionModel {
    createMockSessionSnapshot(request)
    applyMockSessionCommand(session, request)
  }
  class NowPlayingViewModel {
    title: string
    artist: string
    album: string
    currentTrackNumber: number
    totalTracks: number
    progressPercent: number
    status: SessionStatus
    toNowPlayingViewModel(session)
  }
  class Contracts {
    ProviderId
    Track
    PlaybackDevice
    PrepareSessionRequest / Response
    SessionSnapshot
    SessionCommandRequest / Response
    SessionPreparationProgress
  }
  class LynxApi {
    GET /api/health
  }
  App --> MoodView : prompt and prepared request
  App --> NowPlayingView : snapshot and command callback
  App --> SettingsView : renders tab
  App --> MockSessionModel : creates and updates local preview
  NowPlayingView --> NowPlayingViewModel : maps snapshot for display
  MoodView ..> Contracts : PrepareSessionRequest / progress
  App ..> Contracts : session and command types
  MockSessionModel ..> Contracts : typed mock responses
  LynxApi ..> Contracts : no session API wired yet
```

## Contracts — `packages/contracts/src/index.ts`

| Type | Key properties / purpose |
| --- | --- |
| `ProviderId` | `mock \| music-assistant \| spotify`; provider identity. |
| `SessionTrackCount` | Literal `10`; required session size. |
| `SessionStatus` | `ready \| playing \| paused \| stopped \| completed`. |
| `SessionPreparationPhase` | Searching, resolving, checking playability, and one-time shuffle phases. |
| `SessionPreparationProgress` | `phase`, `resolvedTrackCount`, `requiredTrackCount`. |
| `PrepareSessionRequest` | `moodPrompt`, `providerId`. |
| `Track` | Provider-neutral track IDs, title, artist, album, duration, optional year/artwork. |
| `PlaybackDevice` | `id`, `providerId`, `name`, optional `model`. |
| `SessionSnapshot` | Public session state: `id`, provider, prompt, status, current track/number, total, device, position, timestamps; deliberately excludes the queue. |
| `PrepareSessionResponse` | `{ session: SessionSnapshot }`. |
| `SessionCommand` | `play \| pause \| stop \| reset`. |
| `SessionCommandRequest` | `sessionId`, `command`. |
| `SessionCommandResponse` | `command`, `session` (nullable; reset clears it). |

These are shared TypeScript data shapes, not yet HTTP request validators or a generated API schema.

## Frontend — `apps/web/src`

| Area | Responsibility / key functions and properties |
| --- | --- |
| `main.tsx` | Browser entry point; mounts the React app. |
| `App.tsx` | UI state owner: `activeView`, `session`, `moodResetVersion`; `openPreparedSession`, `handleSessionCommand`. |
| `types.ts` | Frontend-only `ViewId` navigation type. |
| `views/MoodView.tsx` | Mood form and mock preparation UI; `submitMood`, `updateMood`, `openSession`; timed quirky progress steps. |
| `views/NowPlayingView.tsx` | Current track, album-art placeholder, play/pause, stop, session progress, reset; emits typed commands. |
| `views/SettingsView.tsx` | Local provider selector and preview-only Music Assistant fields; no provider connection or persistence. |
| `components/BrandHeader.tsx` | SIDE A brand header. |
| `components/PrimaryNavigation.tsx` | Metro-style Mood / Now / Settings pivot navigation. |
| `components/PlaybackIcon.tsx` | Reusable Metro-inspired playback glyphs. |
| `styles/global.css` | Phone-first shell, typography, palette, and shared layout. |
| `styles/mood.css`, `now-playing.css`, `settings.css` | View-specific styling. |

## Models and local mock service — `apps/web/src/models`

| Module | Key function / shape |
| --- | --- |
| `mockSession.ts` | `createMockSessionSnapshot(request)` produces a fixed in-memory preview; `applyMockSessionCommand(session, request)` applies play/pause/stop locally or returns `null` for reset/mismatched IDs. |
| `sessionViewModel.ts` | `NowPlayingViewModel` is the display shape; `toNowPlayingViewModel(session)` maps the current snapshot and derives clamped track count/progress percent. |

These helpers are currently imported directly by `App`; there is no separate API client, repository, or backend service layer yet. The preview snapshot is sample data (including “Uyire” and track 3 of 10), not a prepared ten-track queue.

## API and runtime

| Component | Current state |
| --- | --- |
| `apps/api/src/server.ts` | Fastify server; `GET /api/health` returns `{ status: "ok", service: "lynx-api" }`; no session or provider endpoints. |
| `apps/web/vite.config.ts` | Vite frontend configuration and development API proxy. |
| Root npm workspaces | `packages/contracts`, `apps/api`, `apps/web`; root scripts coordinate development, build, and typecheck. |

## Planned boundaries

| Planned component | Responsibility |
| --- | --- |
| Session/application service | Validate a mood request; coordinate candidate generation, search, resolution, playability checks, exactly-ten enforcement, one-time shuffle, and queue ownership. |
| Provider interface + mock adapter | Generic catalogue search, track resolution, device discovery, and playback; mock fixture implementation for v0.1. |
| Future MA / Spotify adapters | Implement the provider-neutral operations in later releases; no real integration in v0.1. |
| Persistence repository (SQLite) | Persist and restore session, current track, queue position, and playback state. |
| WebSocket event channel | Publish state, progress, track-change, and completion events to the UI. |
| Frontend API/session client | Replace direct mock helper calls with typed HTTP commands and session restoration/subscription. |
| Docker Compose / PWA | Planned local orchestration / installable app direction; neither is implemented. |

## Data flow today and target

**Today:** Mood form → timed local preparation animation → typed `PrepareSessionRequest` → `App` creates a sample `SessionSnapshot` → `NowPlayingView` maps it to `NowPlayingViewModel` → typed command callback updates the local snapshot. Settings remain local UI state.

**Target:** Mood form → backend session service → provider-neutral candidate/search/resolve checks → exactly ten distinct playable tracks → shuffle once and retain private queue → persist session → return public `SessionSnapshot` → UI receives typed playback events and progress. The client never receives or browses the full queue.

## Product constraints represented by the design

- Start only when exactly ten distinct playable tracks are available; never silently start a shorter set.
- Keep the queue hidden and backend-owned; expose only current track and session progress.
- Provide play, pause/resume, and stop; no skip, next, previous, or replay.
- Use mood input with deterministic/mock generation; no listening history, past feedback, likes, dislikes, or personalisation.
- Simulated playback is not audio streaming; MA and Spotify are future adapters.
