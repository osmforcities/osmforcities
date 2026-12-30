import { NominatimResultSchema, type NominatimResult } from "@/schemas/nominatim";
import { InvalidAreaError, fromNominatim } from "@/lib/area-conversion";
import { assertLocalInTests, getUserAgent } from "@/lib/overpass/transport";
import type { Area } from "@/types/area";
import { localeToNameKeys } from "@/lib/area-name";
import { createLogger } from "@/lib/logger";
import { DEFAULT_LOCALE } from "@/i18n/constants";

const logger = createLogger("nominatim");

const PUBLIC_NOMINATIM_HOST = "nominatim.openstreetmap.org";
const PUBLIC_NOMINATIM_API_URL = `https://${PUBLIC_NOMINATIM_HOST}`;
const PUBLIC_NOMINATIM_MIN_INTERVAL_MS = 1000;
const LOOKUP_TIMEOUT_MS = 10_000;
export const NOMINATIM_MAX_WAIT_MS = 5000;

// Nominatim /lookup takes at most 50 ids: https://nominatim.org/release-docs/latest/api/Lookup/
export const LOOKUP_BATCH_SIZE = 50;

export function usesPublicNominatim(): boolean {
  return (process.env.NOMINATIM_API_URL || PUBLIC_NOMINATIM_API_URL).includes(
    PUBLIC_NOMINATIM_HOST
  );
}

const configuredInterval = Number(
  process.env.NOMINATIM_SEARCH_INTERVAL_MS || PUBLIC_NOMINATIM_MIN_INTERVAL_MS
);
const REQUEST_INTERVAL_MS = Math.max(
  Number.isFinite(configuredInterval) ? configuredInterval : PUBLIC_NOMINATIM_MIN_INTERVAL_MS,
  usesPublicNominatim() ? PUBLIC_NOMINATIM_MIN_INTERVAL_MS : 0
);

let nextRequestAt = 0;

export class NominatimBusyError extends Error {
  constructor(readonly retryAfterMs: number) {
    super("Nominatim request queue is busy");
  }
}

export async function waitForNominatimSlot({
  signal,
  maxWaitMs = Infinity,
}: { signal?: AbortSignal; maxWaitMs?: number } = {}): Promise<void> {
  signal?.throwIfAborted();
  const now = Date.now();
  const slot = Math.max(now, nextRequestAt);
  if (slot - now > maxWaitMs) throw new NominatimBusyError(slot - now);
  nextRequestAt = slot + REQUEST_INTERVAL_MS;
  if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
  signal?.throwIfAborted();
}

export function nominatimApiUrl(): string {
  const url = process.env.NOMINATIM_API_URL || PUBLIC_NOMINATIM_API_URL;
  assertLocalInTests(url);
  return url;
}

export function nominatimLanguage(appLocale: string): string {
  return localeToNameKeys(appLocale).join(",");
}

export function logNominatimRequest(kind: "search" | "lookup"): void {
  logger.info("Nominatim request", { kind });
}

export function convertValidAreas<T>(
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

export async function lookupAreas(
  osmRelationIds: number[],
  language: string,
  { maxWaitMs }: { maxWaitMs?: number } = {}
): Promise<Area[] | null> {
  const baseUrl = nominatimApiUrl();
  const acceptLanguage = nominatimLanguage(language);
  const osmIds = osmRelationIds.map((id) => `R${id}`).join(",");

  try {
    await waitForNominatimSlot({ maxWaitMs });
    logNominatimRequest("lookup");
    const response = await fetch(
      `${baseUrl}/lookup?osm_ids=${osmIds}&format=json&addressdetails=1&extratags=1&namedetails=1&accept-language=${encodeURIComponent(acceptLanguage)}`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
        headers: {
          "Accept-Language": acceptLanguage,
          "User-Agent": getUserAgent(),
        },
      }
    );
    if (!response.ok) return null;

    const body: unknown = await response.json();
    if (!Array.isArray(body)) return null;
    const results = body.flatMap((item) => {
      const parsed = NominatimResultSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
    return convertValidAreas(results, fromNominatim);
  } catch (error) {
    if (error instanceof NominatimBusyError) {
      logger.warn("Nominatim lookup skipped, queue busy", { osmIds });
    } else {
      logger.error("Nominatim lookup failed", { osmIds, error });
    }
    return null;
  }
}

export async function getAreaDetailsById(
  osmRelationId: number,
  language: string = DEFAULT_LOCALE
): Promise<Area | null> {
  const areas = await lookupAreas([osmRelationId], language);
  if (!areas) throw new Error(`Nominatim lookup failed: ${osmRelationId}`);
  return areas[0] ?? null;
}
