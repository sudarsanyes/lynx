import type { MoodSearchRequest, MoodSearchResult } from "@lynx/contracts";

export interface MoodSearchConfiguration {
  apiKey?: string;
  model?: string;
}

/** Replaceable mood-prompt to catalogue-candidate service boundary. */
export interface MoodSearchService {
  search(request: MoodSearchRequest, configuration?: MoodSearchConfiguration): Promise<MoodSearchResult>;
}
