import { useQuery } from "@tanstack/react-query";
import type { AreaSearchResult } from "@/lib/area-search";

type UseAreaSearchOptions = {
  searchTerm: string;
  language: string;
  cacheOnly: boolean;
  enabled: boolean;
};

class AreaSearchBusyError extends Error {
  constructor(readonly retryAfterMs: number) {
    super("Area search is busy");
  }
}

/** Null data means a cache-only search found nothing stored for the term. */
export function useAreaSearch({
  searchTerm,
  language,
  cacheOnly,
  enabled,
}: UseAreaSearchOptions) {
  return useQuery({
    queryKey: ["area-search", searchTerm, language, cacheOnly],
    queryFn: async ({ signal }): Promise<AreaSearchResult[] | null> => {
      const params = new URLSearchParams({ q: searchTerm, lang: language });
      if (cacheOnly) params.set("cached", "1");
      const response = await fetch(`/api/areas/search?${params}`, { signal });
      if (response.status === 429) {
        const retryAfterSeconds = Number(response.headers.get("Retry-After")) || 1;
        throw new AreaSearchBusyError(retryAfterSeconds * 1000);
      }
      if (!response.ok) throw new Error(`Area search failed: ${response.status}`);
      return (await response.json()).results;
    },
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: (failureCount, error) =>
      failureCount < 1 && error instanceof AreaSearchBusyError,
    retryDelay: (_, error) =>
      error instanceof AreaSearchBusyError ? error.retryAfterMs : 1000,
  });
}
