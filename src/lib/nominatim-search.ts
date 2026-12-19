import {
  NominatimSearchResponseSchema,
  type NominatimResult,
} from "@/schemas/nominatim";
import {
  dedupeAreas,
  rankByScale,
  toAreaSearchResult,
  type AreaSearchResult,
} from "@/lib/area-search";
import { fromNominatim } from "@/lib/area-conversion";
import { storeAreaLookups } from "@/lib/area-details";
import {
  convertValidAreas,
  logNominatimRequest,
  nominatimApiUrl,
  nominatimLanguage,
  waitForNominatimSlot,
} from "@/lib/nominatim";
import { getUserAgent } from "@/lib/overpass/transport";
import { isSearchableTerm } from "@/lib/search-term";
import { DAY_MS } from "@/lib/time";

const MAX_QUEUE_WAIT_MS = 5000;
const CACHE_TTL_MS = DAY_MS;
const CACHE_MAX_ENTRIES = 1000;

const cache = new Map<string, { results: AreaSearchResult[]; expiresAt: number }>();

function readCache(key: string): AreaSearchResult[] | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt > Date.now()) return entry.results;
  cache.delete(key);
  return null;
}

function writeCache(key: string, results: AreaSearchResult[]): void {
  cache.delete(key);
  if (cache.size >= CACHE_MAX_ENTRIES) {
    cache.delete(cache.keys().next().value!);
  }
  cache.set(key, { results, expiresAt: Date.now() + CACHE_TTL_MS });
}

function toSearchResultWithoutNameTranslations(result: NominatimResult): AreaSearchResult {
  return toAreaSearchResult({ ...result, namedetails: undefined });
}

async function searchAreasWithNominatim(
  searchTerm: string,
  language: string,
  signal?: AbortSignal
): Promise<NominatimResult[]> {
  const baseUrl = nominatimApiUrl();
  const acceptLanguage = nominatimLanguage(language);
  await waitForNominatimSlot({ signal, maxWaitMs: MAX_QUEUE_WAIT_MS });

  logNominatimRequest("search");
  const response = await fetch(
    `${baseUrl}/search?q=${encodeURIComponent(
      searchTerm
    )}&format=json&addressdetails=1&extratags=1&namedetails=1&limit=10&accept-language=${encodeURIComponent(
      acceptLanguage
    )}`,
    {
      signal,
      // A second cache would let a cached=1 answer disagree with a full search.
      cache: "no-store",
      headers: {
        "Accept-Language": acceptLanguage,
        "User-Agent": getUserAgent(),
      },
    }
  );

  if (!response.ok) {
    throw new Error(
      `Nominatim API error: ${response.status} ${response.statusText}`
    );
  }

  const results = NominatimSearchResponseSchema.parse(await response.json());
  return rankByScale(
    dedupeAreas(results.filter((result) => result.osm_type === "relation"))
  );
}

/** With `cacheOnly`, null means the term is not cached and Nominatim was not asked. */
export async function searchAreas(
  searchTerm: string,
  language: string,
  { cacheOnly = false, signal }: { cacheOnly?: boolean; signal?: AbortSignal } = {}
): Promise<AreaSearchResult[] | null> {
  const term = searchTerm.trim().replace(/\s+/g, " ");
  if (!isSearchableTerm(term)) return [];

  const key = `${language}:${term.toLowerCase()}`;
  const cached = readCache(key);
  if (cached || cacheOnly) return cached;

  const found = await searchAreasWithNominatim(term, language, signal);
  await storeAreaLookups(convertValidAreas(found, fromNominatim), language);
  const results = convertValidAreas(found, toSearchResultWithoutNameTranslations);
  writeCache(key, results);
  return results;
}
