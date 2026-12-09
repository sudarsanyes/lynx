import type { MoodSearchRequest, MoodSearchResult, MoodTrackSuggestion } from "@lynx/contracts";
import type { MoodSearchService } from "./moodSearchService.js";

interface GeminiSuggestionResponse {
  suggestions?: unknown;
  matchedThemes?: unknown;
  moodSummary?: unknown;
}

const outputSchema = {
  type: "OBJECT",
  properties: {
    suggestions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          artist: { type: "STRING" },
          album: { type: "STRING" },
          releaseYear: { type: "INTEGER" },
        },
        required: ["title", "artist", "album"],
      },
    },
    matchedThemes: { type: "ARRAY", items: { type: "STRING" } },
    moodSummary: { type: "STRING" },
  },
  required: ["suggestions", "matchedThemes", "moodSummary"],
};

function normalize(value: string): string {
  return value.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function parseSuggestionResponse(value: unknown): GeminiSuggestionResponse {
  if (!value || typeof value !== "object") throw new Error("Gemini returned an invalid mood-search response.");
  return value as GeminiSuggestionResponse;
}

/** Turns a free-form mood into ranked song suggestions; the selected provider resolves them. */
export class GeminiMoodSearchService implements MoodSearchService {
  constructor(
    private readonly apiKey = process.env.GEMINI_API_KEY,
    private readonly model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  ) {}

  async search(request: MoodSearchRequest): Promise<MoodSearchResult> {
    const moodPrompt = request.moodPrompt.trim();
    if (!moodPrompt) throw new Error("Describe a mood before asking for a mix.");
    if (!this.apiKey) {
      throw new Error("Gemini is not configured. Add GEMINI_API_KEY to apps/api/.env.local and restart the API.");
    }
    if (
      !Number.isInteger(request.requiredTrackCount) || request.requiredTrackCount < 1 ||
      !Number.isInteger(request.candidateCount) ||
      request.candidateCount < request.requiredTrackCount || request.candidateCount > 100
    ) {
      throw new Error("The requested number of song suggestions is invalid.");
    }

    const systemInstruction = [
      "You are a music curator. Suggest real, released songs that match the listener's free-form mood prompt.",
      "Return exactly shortlistSize distinct songs, each with a real title, primary artist, and album (use an empty album string only if unknown).",
      "finalMixSize is the number of tracks the app will later resolve and select; it is not the number of suggestions to return.",
      "For this request, return exactly 20 suggestions even though the final mix contains 10 tracks.",
      "Respect language, era, artist, and other constraints in the mood prompt. Do not invent titles or artists.",
      "Rank suggestions from strongest fit to loosest fit. Keep matchedThemes short.",
      "Also return moodSummary: a concise, natural 3-7 word paraphrase of the listener mood prompt, preserving its defining style, era, and language. Do not include quotes or a sentence ending.",
    ].join(" ");
    const userPrompt = JSON.stringify({
      moodPrompt,
      finalMixSize: request.requiredTrackCount,
      shortlistSize: request.candidateCount,
    });
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: outputSchema,
            maxOutputTokens: 4096,
            temperature: 0.3,
          },
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("Gemini mood search timed out. Please try again.");
      }
      throw new Error("Could not reach Gemini. Check the API connection and try again.");
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      let providerMessage = "";
      try {
        const errorPayload = JSON.parse(errorText) as { error?: { message?: unknown } };
        if (typeof errorPayload.error?.message === "string") providerMessage = errorPayload.error.message;
      } catch {
        providerMessage = errorText;
      }
      providerMessage = providerMessage.replaceAll(this.apiKey, "[redacted]").slice(0, 240);
      if (response.status === 401 || response.status === 403) {
        throw new Error(`Gemini rejected the API key or access (HTTP ${response.status}).${providerMessage ? ` ${providerMessage}` : ""}`);
      }
      if (response.status === 404) {
        throw new Error(`Gemini could not find model "${this.model}" (HTTP 404). Choose an available model in apps/api/.env.local.${providerMessage ? ` ${providerMessage}` : ""}`);
      }
      if (response.status === 429) throw new Error("Gemini rate limit reached. Wait a moment and try again.");
      throw new Error(`Gemini mood search failed (HTTP ${response.status}).${providerMessage ? ` ${providerMessage}` : ""}`);
    }

    const payload = await response.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>;
    };
    const text = payload.candidates?.[0]?.content?.parts?.find((part) => typeof part.text === "string")?.text;
    if (typeof text !== "string") throw new Error("Gemini returned no mood-search results.");

    let result: GeminiSuggestionResponse;
    try {
      result = parseSuggestionResponse(JSON.parse(text) as unknown);
    } catch {
      throw new Error("Gemini returned unreadable mood-search results. Please try again.");
    }
    if (!Array.isArray(result.suggestions) || !Array.isArray(result.matchedThemes)) {
      throw new Error("Gemini returned an incomplete mood-search response.");
    }

    const suggestions: MoodTrackSuggestion[] = [];
    const seenSongs = new Set<string>();
    const invalidSuggestions: unknown[] = [];
    const duplicateSuggestions: string[] = [];
    for (const item of result.suggestions) {
      if (!item || typeof item !== "object") {
        invalidSuggestions.push(item);
        continue;
      }
      const candidate = item as Record<string, unknown>;
      if (typeof candidate.title !== "string" || !candidate.title.trim() ||
          typeof candidate.artist !== "string" || !candidate.artist.trim()) {
        invalidSuggestions.push(item);
        continue;
      }
      const suggestion: MoodTrackSuggestion = {
        title: candidate.title.trim(),
        artist: candidate.artist.trim(),
        ...(typeof candidate.album === "string" && candidate.album.trim() ? { album: candidate.album.trim() } : {}),
        ...(typeof candidate.releaseYear === "number" ? { releaseYear: candidate.releaseYear } : {}),
      };
      const key = `${normalize(suggestion.title)}|${normalize(suggestion.artist)}`;
      if (seenSongs.has(key)) {
        duplicateSuggestions.push(`${suggestion.title} — ${suggestion.artist}`);
        continue;
      }
      seenSongs.add(key);
      suggestions.push(suggestion);
    }

    if (suggestions.length !== request.candidateCount) {
      const diagnostic = {
        model: this.model,
        prompt: { systemInstruction, userPrompt },
        expectedSuggestionCount: request.candidateCount,
        receivedSuggestionCount: result.suggestions.length,
        acceptedUniqueSuggestionCount: suggestions.length,
        invalidSuggestions,
        duplicateSuggestions,
        rawResponse: text,
      };
      console.warn("[GeminiMoodSearchService] Gemini suggestions rejected:", JSON.stringify(diagnostic, null, 2));
      throw Object.assign(new Error("Gemini could not return enough distinct song suggestions for this mix. Try another prompt."), { debug: diagnostic });
    }

    const matchedThemes = result.matchedThemes
      .filter((theme): theme is string => typeof theme === "string")
      .map((theme) => theme.trim())
      .filter(Boolean)
      .slice(0, 8);
    const moodSummary = (typeof result.moodSummary === "string" ? result.moodSummary : matchedThemes.slice(0, 2).join(" "))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 72);

    return {
      suggestions,
      ...(moodSummary ? { moodSummary } : {}),
      debug: {
        model: this.model,
        prompt: { systemInstruction, userPrompt },
        returnedSuggestionCount: suggestions.length,
        rawResponse: text,
      },
      matchedThemes,
    };
  }
}
