# SIDE A / LYNX

**SIDE A** is a focused music-listening experience powered by **LYNX**, its provider-neutral curation and playback engine. Describe a mood, receive a complete set of ten distinct playable tracks, and listen through a deliberately linear session.

> **Project status:** The React/Vite three-tab frontend calls a Fastify API for mood-session preparation and play, pause, stop, and reset commands. A deterministic mock mood-search service selects candidates from the local catalogue, and the backend validates, shuffles once, and privately owns the ten-track queue. Playback is simulated; the API keeps sessions in memory, so a backend restart loses them. Settings can separately connect to Music Assistant and discover players, but MA does not provide mood-session search or playback yet.

## What v0.1 is

v0.1 is a complete, usable frontend and backend built around a simulated music provider. It demonstrates the full journey—from a mood prompt to an uninterrupted listening session—without requiring a Music Assistant server, Spotify account, provider credentials, or real external playback.

The mock mood-search service accepts a typed prompt request and returns an internal `MoodSearchResult` JSON object containing candidate tracks and matched themes. It uses deterministic keyword, genre, and year matching against fixture data; it makes no AI or network calls. The session API does not expose that result or the queue: it returns a public `SessionSnapshot` with the current track and progress. This curation service boundary can later be implemented by Gemini or another model without changing the session contract.

## The v0.1 listening flow

1. The listener enters a free-form mood prompt.
2. The backend sends the prompt to a deterministic mock candidate generator behind a provider-neutral curation interface.
3. Catalogue search and track resolution turn candidates into playable track records.
4. The backend validates that it has **exactly ten distinct playable tracks**. It must not silently start a shorter session. If it cannot resolve ten, it reports a clear error and asks for another attempt.
5. The backend shuffles the ten tracks exactly once and owns the resulting queue for the lifetime of the session. The queue is hidden from the listener; the interface shows the current track and session progress, not a browsable upcoming-track list.
6. The listener can select a simulated playback device (the current mock session starts without device selection).
7. The listener starts playback, pauses, resumes, or stops. The frontend receives progress and playback-state events, and the backend automatically advances through the hidden queue.
8. The session ends when the tenth track completes.

While the API process is running, its in-memory session map is the source of truth for the queue, current track, position, and playback state. The browser polls the session endpoint while playback runs. Refresh recovery and durable persistence are not implemented yet; restarting the API loses active sessions.

### Playback controls and boundaries

v0.1 supports play, pause, resume, and stop. It includes simulated device selection, current-track progress, playback events, automatic track progression, and completion handling.

There is no skip, next, previous, or replay control. Listeners cannot reorder, inspect, or reshuffle the queue. A new listening session is created through a new mood prompt.

## Personalisation and data

v0.1 does not use listening history, past feedback, likes, dislikes, or personal preference profiles to improve selections. Mood-based candidates come from the deterministic mock generator only. There are no real Music Assistant or Spotify integrations in this release.

## Planned architecture

For a concise class-style inventory of the current contracts, UI, local mock model, API, and planned service boundaries, see [ARCHITECTURE.md](./ARCHITECTURE.md). It distinguishes implemented code from the target architecture.

The system is divided into product, application, and provider layers:

- **SIDE A frontend:** A React and TypeScript single-page application built with Vite. It collects the mood prompt, presents the current track, simulated device selection, playback controls, progress, and session status.
- **Shared contracts:** TypeScript models for providers, tracks, playback devices, preparation progress, session snapshots, and playback commands. The client snapshot exposes only the current track and progress; the backend retains the hidden queue.
- **LYNX backend:** A Node.js and TypeScript service built with Fastify. It validates requests, creates sessions, resolves candidates, enforces the ten-track invariant, shuffles once, owns the private queue, coordinates playback, and restores persisted state.
- **Provider contract:** A provider-neutral interface for catalogue search, track resolution, device discovery, and playback operations. v0.1 supplies a mock implementation; future Music Assistant and Spotify adapters can implement the same contract.
- **Persistence:** SQLite stores session state so a refresh or backend restart can restore a session according to the final persistence policy.
- **Live updates:** WebSocket events carry playback state, track changes, progress, and completion from the backend to connected clients.
- **Local development and delivery:** Docker Compose is the planned local orchestration path. A Progressive Web App (PWA) experience is a future direction for installability and a polished app-like shell.

The frontend never owns or receives the full queue. Playback decisions and queue progression stay on the backend, keeping the session consistent across refreshes and clients.

## Technology direction

| Area | Planned choice |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, TypeScript, Fastify |
| Session persistence | SQLite |
| Playback updates | WebSocket |
| Local orchestration | Docker Compose |
| App-like experience | PWA direction |

React, TypeScript, Vite, Node.js, TypeScript, and Fastify are implemented. SQLite, WebSocket events, Docker Compose, and PWA packaging remain planned.

## Run the scaffold

Requires Node.js 22.12 or newer and npm. From the repository root:

1. Run npm install once.
2. Run npm run dev.
3. Open http://localhost:5173.

The frontend runs on port 5173, and the API runs on port 3001. The frontend dev server proxies API requests to the backend. `GET /api/health` reports API status. `POST /api/sessions/prepare` accepts `{ moodPrompt, providerId: "mock" }`; the backend's mock search service matches candidates and the session service returns `{ session }`. The internal candidate result is typed JSON, while the full shuffled queue stays private in the API process. Session GET and command routes drive simulated playback and automatic progression. Sessions are not durable across API restarts, playback updates use one-second HTTP polling, and no real audio is streamed. Settings can separately connect to Music Assistant and discover devices; its token is kept in API-process memory and is never returned to the browser. MA search, queue submission, and playback are not wired into sessions.

Useful commands:

- npm run dev — start the frontend and API together.
- npm run build — build both workspaces.
- npm run typecheck — type-check both workspaces.

## Design principles

- **A complete session:** A session starts only when ten distinct, playable tracks are ready.
- **One intentional sequence:** Shuffle once, then let the backend progress through the session without listener queue management.
- **Provider neutrality:** Keep the product and session logic independent of provider-specific APIs.
- **Honest playback:** The mock provider simulates playback and progress; it does not stream real audio.
- **Local-first foundations:** Keep session state in the app’s own persistence layer and avoid requiring third-party accounts for the demo.
- **Metro-inspired experience:** Use panorama-style navigation, a black, white, and grey palette, large expressive lowercase headings, generous whitespace, and album artwork as the focus of Now Playing. Avoid content grids and dashboard clutter.
- **Clear failure behavior:** Explain when a complete set cannot be prepared; never quietly lower the track count.

## Roadmap

### v0.1 — Functional mock-provider experience

- Build the React and TypeScript frontend and the Fastify backend.
- Define generic provider and curation interfaces.
- Implement deterministic mood-based mock candidates, catalogue search, and track resolution.
- Require ten distinct playable tracks before a session can start.
- Shuffle once and keep the queue private and backend-owned.
- Add simulated devices and play, pause, resume, and stop controls.
- Send playback events and progress over WebSocket; advance tracks automatically and complete after track ten.
- Persist and restore sessions across refreshes with SQLite.
- Add Docker Compose for local development and document the eventual PWA direction.

### Later releases — Real providers

- Add Music Assistant and Spotify adapters behind the same provider contract.
- Define provider-specific account linking, device behavior, playback capabilities, and error handling.
- Revisit session recovery and deployment needs based on real provider behavior.

Real provider integrations are future work and are explicitly outside v0.1.

## Current status

The three-tab metro-inspired frontend uses API-backed mock sessions and a Now Playing view-model mapping. The mock mood-search service, private backend queue, exact-ten validation, one-time shuffle, simulated controls, and timed track progression are implemented. Settings supports a separate Music Assistant connection check and player discovery; the token stays only in API-process memory and clears from the form. MA-backed sessions, persistent SQLite storage, WebSocket events, Docker Compose, and PWA functionality remain unimplemented.
