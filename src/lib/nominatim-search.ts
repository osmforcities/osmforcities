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
import { InvalidAreaError } from "@/lib/area-conversion";
import { nominatimApiUrl } from "@/lib/nominatim";
import { getUserAgent } from "@/lib/overpass/transport";

const MIN_SEARCH_CHARS = 3;
const DEFAULT_SEARCH_INTERVAL_MS = 1000;
const MAX_QUEUE_WAIT_MS = 5000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 1000;

let nextSearchAt = 0;
const cache = new Map<string, { results: AreaSearchResult[]; expiresAt: number }>();

export class SearchBusyError extends Error {
  constructor(readonly retryAfterMs: number) {
    super("Area search is busy");
  }
}

function searchIntervalMs(): number {
  const configured = Number(process.env.NOMINATIM_SEARCH_INTERVAL_MS);
  return configured > 0 ? configured : DEFAULT_SEARCH_INTERVAL_MS;
}

// An aborted wait hands its slot back when nothing has queued behind it.
function waitForSearchSlot(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const now = Date.now();
  const slot = Math.max(now, nextSearchAt);
  if (slot - now > MAX_QUEUE_WAIT_MS) throw new SearchBusyError(slot - now);
  const interval = searchIntervalMs();
  nextSearchAt = slot + interval;
  if (slot <= now) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      if (nextSearchAt === slot + interval) nextSearchAt = slot;
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, slot - now);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function normalizeSearchTerm(searchTerm: string): string {
  return searchTerm.trim().replace(/\s+/g, " ");
}

function cacheKey(searchTerm: string, language: string): string {
  return `${language}:${normalizeSearchTerm(searchTerm).toLowerCase()}`;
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

function toAreaSearchResults(results: NominatimResult[]): AreaSearchResult[] {
  return results.flatMap((result) => {
    try {
      return [toAreaSearchResult(result)];
    } catch (error) {
      if (error instanceof InvalidAreaError) return [];
      throw error;
    }
  });
}

async function searchAreasWithNominatim(
  searchTerm: string,
  language: string,
  signal?: AbortSignal
): Promise<NominatimResult[]> {
  const baseUrl = nominatimApiUrl();
  await waitForSearchSlot(signal);

  const response = await fetch(
    `${baseUrl}/search?q=${encodeURIComponent(
      searchTerm
    )}&format=json&addressdetails=1&extratags=1&limit=10&accept-language=${encodeURIComponent(
      language
    )}`,
    {
      signal,
      cache: "no-store",
      headers: {
        "Accept-Language": language,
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
  const term = normalizeSearchTerm(searchTerm);
  if (term.length < MIN_SEARCH_CHARS) return [];

  const key = cacheKey(term, language);
  const cached = readCache(key);
  if (cached || cacheOnly) return cached;

  const results = toAreaSearchResults(
    await searchAreasWithNominatim(term, language, signal)
  );
  writeCache(key, results);
  return results;
}
