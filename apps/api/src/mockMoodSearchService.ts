import type { MoodSearchRequest, MoodSearchResult, Track } from "@lynx/contracts";
import { mockCatalogue } from "./mockCatalogue.js";

/** Adapter contract for prompt-to-candidate services (mock now, Gemini later). */
export interface MoodSearchService {
  search(request: MoodSearchRequest): Promise<MoodSearchResult>;
}

type MoodRule = {
  theme: string;
  pattern: RegExp;
  genres?: string[];
  minYear?: number;
  maxYear?: number;
};

const moodRules: MoodRule[] = [
  {
    theme: "mellow",
    pattern: /\b(mellow|calm|quiet|soft|gentle|relax(?:ed|ing)?|peaceful|soothing)\b/i,
    genres: ["Melody", "LoFi", "Classical", "Folk", "Soft Rock"],
  },
  {
    theme: "romantic",
    pattern: /\b(romantic|romance|love|lovers?|heartfelt|intimate)\b/i,
    genres: ["Romance", "Melody", "Soft Rock"],
  },
  {
    theme: "nostalgic",
    pattern: /\b(nostalgic|nostalgia|old|classic|throwback)\b/i,
    maxYear: 2018,
  },
  {
    theme: "90s",
    pattern: /\b(90s|1990s|nineties)\b/i,
    minYear: 1990,
    maxYear: 1999,
  },
  {
    theme: "2000s",
    pattern: /\b(2000s|noughties)\b/i,
    minYear: 2000,
    maxYear: 2009,
  },
  {
    theme: "rainy",
    pattern: /\b(rain|rainy|monsoon|drizzle|cloudy)\b/i,
    genres: ["Melody", "LoFi", "Folk", "Romance"],
  },
  {
    theme: "energetic",
    pattern: /\b(energetic|upbeat|dance|party|fast|workout|lively|pump(?:ed)?)\b/i,
    genres: ["Dance", "Electronic", "Pop", "Mass", "Rock", "Motivation"],
  },
  {
    theme: "motivational",
    pattern: /\b(motivat(?:e|ed|ing|ional)|inspir(?:e|ed|ing)|hopeful|confident|strong|uplifting)\b/i,
    genres: ["Motivation", "Mass", "Rock", "Pop"],
  },
  {
    theme: "folk",
    pattern: /\b(folk|acoustic|rootsy|earthy)\b/i,
    genres: ["Folk", "Classical"],
  },
  {
    theme: "classical",
    pattern: /\b(classical|traditional|instrumental|orchestral)\b/i,
    genres: ["Classical", "Folk"],
  },
  {
    theme: "late night",
    pattern: /\b(late night|midnight|night|after dark|insomnia)\b/i,
    genres: ["LoFi", "Melody", "Classical"],
  },
];

function stableTieBreak(prompt: string, trackId: string): number {
  const value = `${prompt.toLowerCase()}::${trackId}`;
  return [...value].reduce((hash, character) =>
    ((hash * 31) + character.charCodeAt(0)) >>> 0, 7);
}

function scoreTrack(track: Track, terms: string[], activeRules: MoodRule[]): number {
  const text = [track.title, track.artist, track.album, track.genre, track.language]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  let score = terms.reduce((total, term) => total + (text.includes(term) ? 3 : 0), 0);

  for (const rule of activeRules) {
    if (rule.genres?.includes(track.genre ?? "")) score += 5;
    if (rule.maxYear && track.releaseYear && track.releaseYear <= rule.maxYear) score += 2;
    if (rule.minYear && track.releaseYear && track.releaseYear >= rule.minYear) score += 2;
  }

  return score;
}

/** Local mock mood analyzer; returns a ranked 20-track shortlist for provider resolution. */
export class MockMoodSearchService implements MoodSearchService {
  async search(request: MoodSearchRequest): Promise<MoodSearchResult> {
    const prompt = request.moodPrompt.trim();
    if (!prompt) {
      throw new Error("Describe a mood before asking for a mix.");
    }
    if (
      !Number.isInteger(request.requiredTrackCount) ||
      request.requiredTrackCount < 1 ||
      request.requiredTrackCount > mockCatalogue.length ||
      !Number.isInteger(request.candidateCount) ||
      request.candidateCount < request.requiredTrackCount ||
      request.candidateCount > mockCatalogue.length
    ) {
      throw new Error("The requested mix size is not available in the mock catalogue.");
    }

    const activeRules = moodRules.filter((rule) => rule.pattern.test(prompt));
    const terms = prompt.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((term) => term.length >= 3);
    const tracks = [...mockCatalogue]
      .sort((left, right) => {
        const scoreDelta = scoreTrack(right, terms, activeRules)
          - scoreTrack(left, terms, activeRules);
        if (scoreDelta) return scoreDelta;
        return stableTieBreak(prompt, left.id) - stableTieBreak(prompt, right.id);
      })
      .slice(0, request.candidateCount);

    return {
      tracks,
      matchedThemes: activeRules.map((rule) => rule.theme),
    };
  }
}
