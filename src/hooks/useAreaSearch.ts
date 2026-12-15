import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AreaSearchResult } from "@/lib/area-search";
import { MINUTE_MS, SECOND_MS } from "@/lib/time";

type UseAreaSearchOptions = {
  searchTerm: string;
  language: string;
  cacheOnly: boolean;
  enabled: boolean;
};

const retryAfterMs = (error: Error) =>
  "retryAfterMs" in error ? Number(error.retryAfterMs) : null;

/** Null data means a cache-only search found nothing stored for the term. */
export function useAreaSearch({
  searchTerm,
  language,
  cacheOnly,
  enabled,
}: UseAreaSearchOptions) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: ["area-search", searchTerm, language, cacheOnly],
    queryFn: async ({ signal }): Promise<AreaSearchResult[] | null> => {
      const params = new URLSearchParams({ q: searchTerm, lang: language });
      if (cacheOnly) params.set("cached", "1");
      const response = await fetch(`/api/areas/search?${params}`, { signal });
      if (response.status === 429) {
        const seconds = Number(response.headers.get("Retry-After")) || 1;
        throw Object.assign(new Error("Area search is busy"), {
          retryAfterMs: seconds * SECOND_MS,
        });
      }
      if (!response.ok) throw new Error(`Area search failed: ${response.status}`);
      const { results } = await response.json();
      if (!cacheOnly) {
        queryClient.setQueryData(["area-search", searchTerm, language, true], results);
      }
      return results;
    },
    enabled,
    staleTime: 5 * MINUTE_MS,
    retry: (failureCount, error) => failureCount < 1 && retryAfterMs(error) !== null,
    retryDelay: (_, error) => retryAfterMs(error) ?? SECOND_MS,
  });
}
