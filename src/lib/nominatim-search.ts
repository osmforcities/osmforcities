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
import { InvalidAreaError, fromNominatim } from "@/lib/area-conversion";
import { storeAreaLookups } from "@/lib/area-details";
import {
  logNominatimRequest,
  nominatimApiUrl,
  nominatimLanguage,
  usesPublicNominatim,
} from "@/lib/nominatim";
import { getUserAgent } from "@/lib/overpass/transport";
import { isSearchableTerm } from "@/lib/search-term";
import { DAY_MS } from "@/lib/time";

const PUBLIC_NOMINATIM_MIN_INTERVAL_MS = 1000;
const configuredInterval = Number(
  process.env.NOMINATIM_SEARCH_INTERVAL_MS || PUBLIC_NOMINATIM_MIN_INTERVAL_MS
);
const SEARCH_INTERVAL_MS = Math.max(
  Number.isFinite(configuredInterval) ? configuredInterval : PUBLIC_NOMINATIM_MIN_INTERVAL_MS,
  usesPublicNominatim() ? PUBLIC_NOMINATIM_MIN_INTERVAL_MS : 0
);
const MAX_QUEUE_WAIT_MS = 5000;
const CACHE_TTL_MS = DAY_MS;
const CACHE_MAX_ENTRIES = 1000;

let nextSearchAt = 0;
const cache = new Map<string, { results: AreaSearchResult[]; expiresAt: number }>();

export class SearchBusyError extends Error {
  constructor(readonly retryAfterMs: number) {
    super("Area search is busy");
  }
}

async function waitForSearchSlot(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const now = Date.now();
  const slot = Math.max(now, nextSearchAt);
  if (slot - now > MAX_QUEUE_WAIT_MS) throw new SearchBusyError(slot - now);
  nextSearchAt = slot + SEARCH_INTERVAL_MS;
  if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
  signal?.throwIfAborted();
}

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

function convertValidAreas<T>(
  results: NominatimResult[],
  convert: (result: NominatimResult) => T
): T[] {
  return results.flatMap((result) => {
    try {
      return [convert(result)];
    } catch (error) {
      if (error instanceof InvalidAreaError) return [];
      throw error;
    }
  });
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
  await waitForSearchSlot(signal);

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
