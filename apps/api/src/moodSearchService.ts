import type { MoodSearchRequest, MoodSearchResult } from "@lynx/contracts";

/** Replaceable mood-prompt to catalogue-candidate service boundary. */
export interface MoodSearchService {
  search(request: MoodSearchRequest): Promise<MoodSearchResult>;
}
