import { NominatimSearchResponseSchema } from "@/schemas/nominatim";
import { fromNominatim } from "@/lib/area-conversion";
import { assertLocalInTests, getUserAgent } from "@/lib/overpass/transport";
import type { Area } from "@/types/area";
import { localeToNameKeys } from "@/lib/area-name";
import { createLogger } from "@/lib/logger";

const logger = createLogger("nominatim");

const PUBLIC_NOMINATIM_HOST = "nominatim.openstreetmap.org";
const PUBLIC_NOMINATIM_API_URL = `https://${PUBLIC_NOMINATIM_HOST}`;

export function usesPublicNominatim(): boolean {
  return (process.env.NOMINATIM_API_URL || PUBLIC_NOMINATIM_API_URL).includes(
    PUBLIC_NOMINATIM_HOST
  );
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

/**
 * Fetch area details by OSM relation ID
 * @param osmRelationId - The OSM relation ID
 * @param language - The language code for the response (e.g., 'en', 'pt-BR', 'es')
 * @returns Promise<Area | null> - Area details or null if not found
 */
export async function getAreaDetailsById(
  osmRelationId: number,
  language: string = "en"
): Promise<Area | null> {
  const baseUrl = nominatimApiUrl();
  const acceptLanguage = nominatimLanguage(language);

  try {
    logNominatimRequest("lookup");
    const response = await fetch(
      `${baseUrl}/lookup?osm_ids=R${osmRelationId}&format=json&addressdetails=1&extratags=1&namedetails=1&accept-language=${encodeURIComponent(acceptLanguage)}`,
      {
        next: { revalidate: 86400 }, // 24 hours
        headers: {
          "Accept-Language": acceptLanguage,
          "User-Agent": getUserAgent(),
        },
      }
    );

    if (!response.ok) {
      return null;
    }

    const rawData = await response.json();
    if (!rawData || rawData.length === 0) {
      return null;
    }

    // Validate with Zod before conversion (same schema as area search)
    const validatedData = NominatimSearchResponseSchema.parse(rawData);
    const result = validatedData[0];

    return fromNominatim(result);
  } catch (error) {
    console.error("Error fetching area details:", error);
    return null;
  }
}
