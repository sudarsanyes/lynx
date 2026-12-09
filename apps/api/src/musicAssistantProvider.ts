import type {
  MusicAssistantConnectRequest,
  MusicAssistantConnectionStatus,
  MusicAssistantPlayer,
  MoodTrackSuggestion,
  Track,
} from "@lynx/contracts";

interface MusicAssistantApiPlayer {
  player_id: string;
  name: string;
  available: boolean;
  playback_state?: string;
}

interface MusicAssistantConnection extends MusicAssistantConnectRequest {
  serverName: string;
  serverVersion: string;
  players: MusicAssistantPlayer[];
}

let activeConnection: MusicAssistantConnection | null = null;

export interface MusicAssistantCandidateMatch {
  track: Track;
  matchScore: number;
}

function makeBaseUrl(serverAddress: string, port: number): string {
  const host = serverAddress.trim().replace(/^https?:\/\//i, "");
  if (!host || /[\s/@?#]/.test(host) || host.includes("://")) {
    throw new Error("Enter a server address without a path or credentials.");
  }
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("Enter a valid server port from 1 to 65535.");
  }
  return `http://${host}:${port}`;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function commandError(payload: unknown, fallbackText: string): string {
  const body = record(payload);
  const error = body?.error;
  if (typeof error === "string" && error.trim()) return error.trim();
  const nestedError = record(error);
  for (const value of [
    nestedError?.message,
    body?.message,
    body?.details,
  ]) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return fallbackText.trim().slice(0, 500);
}

async function runCommand(
  baseUrl: string,
  accessToken: string,
  command: string,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        message_id: crypto.randomUUID(),
        command,
        args,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error("Could not reach the Music Assistant API. Check the address and port.");
  }

  const responseText = await response.text();
  const payload = parseJson(responseText);
  const body = record(payload);
  if (response.status === 401 || response.status === 403) {
    throw new Error("Music Assistant rejected the access token or its permissions.");
  }
  if (!response.ok) {
    const detail = commandError(payload, responseText);
    throw new Error(
      `Music Assistant API returned HTTP ${response.status}${detail ? `: ${detail}` : "."}`,
    );
  }
  if (body?.error) {
    throw new Error(`Music Assistant could not complete the requested API command: ${commandError(payload, "")}`);
  }
  return body && "result" in body ? body.result : payload;
}

function parsePlayers(result: unknown): MusicAssistantPlayer[] {
  const list = Array.isArray(result)
    ? result
    : Array.isArray(record(result)?.players)
      ? record(result)?.players as unknown[]
      : [];

  return list.flatMap((item) => {
    const player = record(item);
    if (
      !player ||
      typeof player.player_id !== "string" ||
      typeof player.name !== "string"
    ) {
      return [];
    }
    return [{
      id: player.player_id,
      name: player.name,
      available: player.available === true,
      playbackState: typeof player.playback_state === "string"
        ? player.playback_state
        : undefined,
    }];
  });
}

export async function connectToMusicAssistant(
  input: MusicAssistantConnectRequest,
): Promise<MusicAssistantConnectionStatus> {
  if (!input.accessToken.trim()) {
    throw new Error("Enter your Music Assistant access token.");
  }

  const baseUrl = makeBaseUrl(input.serverAddress, input.port);
  let infoResponse: Response;
  try {
    infoResponse = await fetch(`${baseUrl}/info`, {
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error("Could not reach the Music Assistant server. Check that it is online and reachable from this computer.");
  }
  if (!infoResponse.ok) {
    throw new Error(`Music Assistant server info returned HTTP ${infoResponse.status}.`);
  }

  const info = record(parseJson(await infoResponse.text()));
  if (!info) {
    throw new Error("The address responded, but did not return Music Assistant server information.");
  }

  const players = parsePlayers(await runCommand(
    baseUrl,
    input.accessToken,
    "players/all",
    { return_unavailable: true, return_disabled: false },
  ));

  activeConnection = {
    serverAddress: input.serverAddress.trim(),
    port: input.port,
    accessToken: input.accessToken,
    serverName: typeof info.name === "string" ? info.name : "Music Assistant",
    serverVersion: typeof info.server_version === "string" ? info.server_version : "unknown",
    players,
  };

  return getMusicAssistantStatus();
}

export function getMusicAssistantStatus(): MusicAssistantConnectionStatus {
  if (!activeConnection) {
    return { connected: false as const };
  }

  const { serverAddress, port, serverName, serverVersion, players } = activeConnection;
  return {
    connected: true as const,
    serverAddress,
    port,
    serverName,
    serverVersion,
    players,
  };
}

export function disconnectMusicAssistant(): void {
  activeConnection = null;
}

function requireConnection(): MusicAssistantConnection {
  if (!activeConnection) {
    throw new Error("Connect Music Assistant in Settings before preparing or playing this mix.");
  }
  return activeConnection;
}

function normalizedTitle(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function parseTrackArtists(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item === "string") return [item];
    const artist = record(item);
    return typeof artist?.name === "string" ? [artist.name] : [];
  });
}

function parseTrackImages(value: unknown, baseUrl: string): string | undefined {
  if (!Array.isArray(value)) return undefined;
  for (const item of value) {
    const image = record(item);
    if (!image) continue;

    const imagePath = typeof image.path === "string" ? image.path : "";
    if (image.remotely_accessible === true && /^https?:\/\//i.test(imagePath)) {
      return imagePath;
    }

    // Music Assistant image paths are often internal provider paths, not browser URLs.
    // Prefer the canonical proxy ID when available; older server schemas use a path query.
    if (typeof image.proxy_id === "string" && image.proxy_id) {
      return `${baseUrl}/imageproxy/${encodeURIComponent(image.proxy_id)}?size=512`;
    }

    if (imagePath && typeof image.provider === "string" && image.provider) {
      const encodedPath = encodeURIComponent(encodeURIComponent(imagePath));
      const encodedProvider = encodeURIComponent(image.provider);
      return `${baseUrl}/imageproxy?path=${encodedPath}&provider=${encodedProvider}&size=512`;
    }
  }
  return undefined;
}

function mapMusicAssistantTrack(value: unknown, candidate: MoodTrackSuggestion, baseUrl: string): Track | null {
  const item = record(value);
  if (!item || item.is_playable === false) return null;

  const title = typeof item.name === "string" ? item.name : "";
  const uri = typeof item.uri === "string" ? item.uri : "";
  const durationMs = typeof item.duration === "number" ? item.duration * 1_000 : 0;
  if (!title || !uri || durationMs <= 0) return null;

  const album = record(item.album);
  const artists = parseTrackArtists(item.artists ?? item.artist);
  const artistName = artists.join(", ") || candidate.artist;
  const albumName = typeof album?.name === "string"
    ? album.name
    : typeof item.album === "string" ? item.album : candidate.album ?? "";
  const images = parseTrackImages(record(item.metadata)?.images, baseUrl);

  return {
    id: `ma-${encodeURIComponent(uri)}`,
    providerId: "music-assistant",
    providerTrackId: uri,
    title,
    artist: artistName,
    album: albumName,
    ...(typeof item.year === "number" ? { releaseYear: item.year } : candidate.releaseYear ? { releaseYear: candidate.releaseYear } : {}),
    durationMs,
    artworkUrl: images,
  };
}

/** Resolve one analyzer candidate to its best playable match in Music Assistant. */
export async function resolveMusicAssistantCandidate(candidate: MoodTrackSuggestion): Promise<MusicAssistantCandidateMatch | null> {
  const connection = requireConnection();
  const baseUrl = makeBaseUrl(connection.serverAddress, connection.port);
  const result = await runCommand(
    baseUrl,
    connection.accessToken,
    "music/search",
    {
      search_query: `${candidate.title} ${candidate.artist}`,
      media_types: ["track"],
      limit: 5,
    },
  );

  const candidates = Array.isArray(record(result)?.tracks)
    ? record(result)?.tracks as unknown[]
    : Array.isArray(result) ? result : [];
  const targetTitle = normalizedTitle(candidate.title);
  const targetArtist = normalizedTitle(candidate.artist);
  const targetAlbum = normalizedTitle(candidate.album ?? "");
  const matching = candidates
    .map((value) => {
      const item = record(value);
      if (!item || typeof item.name !== "string") return null;
      const track = mapMusicAssistantTrack(value, candidate, baseUrl);
      if (!track) return null;
      const resultTitle = normalizedTitle(track.title);
      const titleMatches = resultTitle === targetTitle || resultTitle.includes(targetTitle) || targetTitle.includes(resultTitle);
      if (!titleMatches) return null;
      const resultArtist = normalizedTitle(parseTrackArtists(item.artists ?? item.artist).join(" "));
      const resultAlbum = normalizedTitle(typeof item.album === "string" ? item.album : String(record(item.album)?.name ?? ""));
      const artistMatches = !!resultArtist && !!targetArtist && (resultArtist === targetArtist || resultArtist.includes(targetArtist) || targetArtist.includes(resultArtist));
      const albumMatches = !!targetAlbum && !!resultAlbum && (resultAlbum === targetAlbum || resultAlbum.includes(targetAlbum) || targetAlbum.includes(resultAlbum));
      const score = (resultTitle === targetTitle ? 100 : 55)
        + (artistMatches ? (resultArtist === targetArtist ? 40 : 25) : 0)
        + (albumMatches ? (resultAlbum === targetAlbum ? 15 : 8) : 0)
        + (candidate.releaseYear && track.releaseYear === candidate.releaseYear ? 2 : 0);
      return { track, matchScore: score };
    })
    .filter((item): item is MusicAssistantCandidateMatch => item !== null)
    .sort((left, right) => right.matchScore - left.matchScore)[0] ?? null;

  return matching;
}

/** Send only the current LYNX queue item to MA and start that one stream. */
export async function playMusicAssistantTrack(playerId: string, track: Track): Promise<void> {
  const connection = requireConnection();
  if (track.providerId !== "music-assistant" || !track.providerTrackId) {
    throw new Error("Music Assistant playback requires a resolved track URI.");
  }
  await runCommand(
    makeBaseUrl(connection.serverAddress, connection.port),
    connection.accessToken,
    "player_queues/play_media",
    {
      queue_id: playerId,
      media: track.providerTrackId,
      option: "replace",
    },
  );
}

export type MusicAssistantQueueCommand = "play" | "pause" | "stop" | "clear";

export async function commandMusicAssistantQueue(
  playerId: string,
  command: MusicAssistantQueueCommand,
): Promise<void> {
  const connection = requireConnection();
  await runCommand(
    makeBaseUrl(connection.serverAddress, connection.port),
    connection.accessToken,
    `player_queues/${command}`,
    { queue_id: playerId },
  );
}

export interface MusicAssistantQueueState {
  state: string;
  elapsedTimeMs: number;
  currentTrackUri: string | null;
}

/** Read the state and position of the one current MA stream; LYNX owns track order. */
export async function getMusicAssistantQueueState(
  playerId: string,
): Promise<MusicAssistantQueueState | null> {
  const connection = requireConnection();
  const result = await runCommand(
    makeBaseUrl(connection.serverAddress, connection.port),
    connection.accessToken,
    "player_queues/all",
  );
  const queues = Array.isArray(result)
    ? result
    : Object.values(record(result) ?? {});
  const queue = queues.map(record).find((item) =>
    item?.queue_id === playerId || item?.player_id === playerId,
  );
  if (!queue) return null;

  const elapsedTime = typeof queue.elapsed_time === "number" ? queue.elapsed_time : 0;
  const currentItem = record(queue.current_item);
  const mediaItem = record(currentItem?.media_item);
  return {
    state: typeof queue.state === "string" ? queue.state.toLowerCase() : "idle",
    elapsedTimeMs: Math.max(0, elapsedTime * 1_000),
    currentTrackUri: typeof mediaItem?.uri === "string"
      ? mediaItem.uri
      : typeof currentItem?.uri === "string"
        ? currentItem.uri
        : null,
  };
}
