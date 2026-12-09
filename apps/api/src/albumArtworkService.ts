import type { Track } from "@lynx/contracts";

interface CachedArtwork {
  artworkUrl: string | null;
  expiresAt: number;
}

const artworkCache = new Map<string, CachedArtwork>();
let musicBrainzQueue: Promise<void> = Promise.resolve();
let lastMusicBrainzRequestAt = 0;

function normalize(value: string): string {
  return value.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function quoteMusicBrainz(value: string): string {
  return JSON.stringify(value);
}

async function searchMusicBrainz(url: string): Promise<Response> {
  const request = musicBrainzQueue.then(async () => {
    const waitMs = Math.max(0, 1_100 - (Date.now() - lastMusicBrainzRequestAt));
    if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs));
    lastMusicBrainzRequestAt = Date.now();
    return fetch(url, {
      headers: {
        accept: "application/json",
        "user-agent": "SIDE-A-LYNX/0.1 (https://github.com/sudarsanyes/lynx)",
      },
      signal: AbortSignal.timeout(8_000),
    });
  });
  musicBrainzQueue = request.then(() => undefined, () => undefined);
  return request;
}

function creditNames(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value.map((credit) => {
    if (!credit || typeof credit !== "object") return "";
    const item = credit as Record<string, unknown>;
    if (typeof item.name === "string") return item.name;
    const artist = item.artist;
    if (artist && typeof artist === "object" && typeof (artist as Record<string, unknown>).name === "string") {
      return (artist as Record<string, unknown>).name as string;
    }
    return "";
  }).filter(Boolean).join(" ");
}

async function searchCover(track: Track): Promise<string | null> {
  const query = `release:${quoteMusicBrainz(track.album)} AND artist:${quoteMusicBrainz(track.artist)}`;
  const params = new URLSearchParams({ query, fmt: "json", limit: "5" });
  try {
    const response = await searchMusicBrainz(`https://musicbrainz.org/ws/2/release/?${params}`);
    if (!response.ok) return null;
    const payload = await response.json() as { releases?: unknown };
    if (!Array.isArray(payload.releases)) return null;

    const albumName = normalize(track.album);
    const artistName = normalize(track.artist);
    const releases = payload.releases.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const release = entry as Record<string, unknown>;
      if (typeof release.id !== "string" || typeof release.title !== "string") return [];
      if (normalize(release.title) !== albumName) return [];
      const credit = normalize(creditNames(release["artist-credit"]));
      if (!credit || (!credit.includes(artistName) && !artistName.includes(credit))) return [];
      const score = typeof release.score === "number" ? release.score : 0;
      const date = typeof release.date === "string" ? release.date : "";
      const yearMatches = track.releaseYear && date.startsWith(String(track.releaseYear));
      return [{ id: release.id, score, yearMatches }];
    }).sort((left, right) => Number(right.yearMatches) - Number(left.yearMatches) || right.score - left.score);

    const releaseId = releases[0]?.id;
    return releaseId ? `https://coverartarchive.org/release/${releaseId}/front-500` : null;
  } catch {
    // Art lookup is best-effort and must never prevent a mood mix from being prepared.
    return null;
  }
}

/** Find an open-catalogue cover for a track when provider artwork is absent or synthetic. */
export async function findAlbumArtwork(track: Track): Promise<string | null> {
  if (!track.album.trim() || !track.artist.trim()) return null;
  const key = `${normalize(track.artist)}|${normalize(track.album)}|${track.releaseYear ?? ""}`;
  const cached = artworkCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.artworkUrl;

  const artworkUrl = await searchCover(track);
  artworkCache.set(key, {
    artworkUrl,
    expiresAt: Date.now() + (artworkUrl ? 30 : 6) * 24 * 60 * 60 * 1_000,
  });
  return artworkUrl;
}
