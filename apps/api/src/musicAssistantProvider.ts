import type {
  MusicAssistantConnectRequest,
  MusicAssistantConnectionStatus,
  MusicAssistantPlayer,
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

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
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

  const payload = await readJson(response);
  const body = record(payload);
  if (response.status === 401 || response.status === 403) {
    throw new Error("Music Assistant rejected the access token or its permissions.");
  }
  if (!response.ok) {
    throw new Error(`Music Assistant API returned HTTP ${response.status}.`);
  }
  if (body?.error) {
    throw new Error("Music Assistant could not complete the requested API command.");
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

  const info = record(await readJson(infoResponse));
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
