# SIDE A / LYNX

**SIDE A** is a focused music-listening experience powered by **LYNX**, its provider-neutral curation and playback engine. Describe a mood, receive a complete set of ten distinct playable tracks, and listen through a deliberately linear session.

> **Project status:** The initial monorepo scaffold is in place: a React/Vite frontend with Mood, Now Playing, and Settings screens, plus a Fastify API health endpoint. Mood submission shows timed progress, then opens an in-memory mock session. Reset clears it and returns to Mood. No backend queue or playback is created yet. Architecture and stack below describe the agreed direction, not shipped capabilities.

## What v0.1 is

v0.1 is a complete, usable frontend and backend built around a simulated music provider. It demonstrates the full journey—from a mood prompt to an uninterrupted listening session—without requiring a Music Assistant server, Spotify account, provider credentials, or real external playback.

The mock provider exposes generic provider-style APIs for catalogue search, track resolution, device discovery, and playback. It returns deterministic fixture data so the same mood and catalogue produce predictable candidates. The provider interface is designed so real adapters can be added later without coupling the product flow to a vendor.

## The v0.1 listening flow

1. The listener enters a free-form mood prompt.
2. The backend sends the prompt to a deterministic mock candidate generator behind a provider-neutral curation interface.
3. Catalogue search and track resolution turn candidates into playable track records.
4. The backend validates that it has **exactly ten distinct playable tracks**. It must not silently start a shorter session. If it cannot resolve ten, it reports a clear error and asks for another attempt.
5. The backend shuffles the ten tracks exactly once and owns the resulting queue for the lifetime of the session. The queue is hidden from the listener; the interface shows the current track and session progress, not a browsable upcoming-track list.
6. The listener selects a simulated playback device.
7. The listener starts playback, pauses, resumes, or stops. The frontend receives progress and playback-state events, and the backend automatically advances through the hidden queue.
8. The session ends when the tenth track completes.

Sessions persist across a page refresh. The backend remains the source of truth for the session, current track, queue position, and playback state; the frontend reconnects and restores the current session after reload.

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

These choices describe the planned v0.1 architecture. They are not yet evidence of implemented or verified runtime behavior.

## Run the scaffold

Requires Node.js 22.12 or newer and npm. From the repository root:

1. Run npm install once.
2. Run npm run dev.
3. Open http://localhost:5173.

The frontend runs on port 5173, and the API runs on port 3001. The frontend dev server proxies API requests to the backend. The only API route currently implemented is GET /api/health; it returns a basic service status. The frontend has Mood, Now Playing, and Settings tabs. Mood submission cycles through playful preparation messages and opens an in-memory mock session. Reset clears the preview and returns to Mood. No backend queue is created, provider is connected, or audio is streamed.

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

The three-tab frontend is in place with local preview interactions, typed session commands, and a view-model mapping from shared contracts. The backend still exposes only its health endpoint. Mood preparation and playback controls use a mock client model; no backend queue exists yet. The public session contract omits the private queue and exposes only the current track and progress. Provider connections, real playback, database persistence, WebSocket events, Docker Compose, and PWA functionality are not implemented yet.
