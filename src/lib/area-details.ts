import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { toStoredNames } from "@/lib/area-name";
import { isAreaInfoStale } from "@/lib/area-refresh";
import { createLogger } from "@/lib/logger";
import { getAreaDetailsById } from "@/lib/nominatim";
import type { Area } from "@/types/area";

const logger = createLogger("area-details");

type LocalizedFields = Pick<Area, "name" | "displayName" | "country" | "state">;

type StoredAreaDetails = {
  newestLookup: Area;
  localized: Record<string, LocalizedFields & { storedAt: string }>;
};

export const getAreaDetails = cache(
  async (areaId: number, locale: string): Promise<Area | null> => {
    const row = await prisma.area.findUnique({
      where: { id: areaId },
      select: { details: true },
    });
    const stored = row?.details as StoredAreaDetails | null | undefined;
    const localized = stored?.localized[locale];
    const storedForLocale = localized && {
      ...stored.newestLookup,
      ...localizedFields(localized),
    };
    if (storedForLocale && !isAreaInfoStale(new Date(localized.storedAt))) {
      return storedForLocale;
    }

    const lookup = await getAreaDetailsById(areaId, locale);
    if (!lookup) return storedForLocale ?? stored?.newestLookup ?? null;

    await storeAreaDetails(lookup, {
      newestLookup: lookup,
      localized: {
        ...stored?.localized,
        [locale]: { storedAt: new Date().toISOString(), ...localizedFields(lookup) },
      },
    });
    return lookup;
  }
);

function localizedFields({ name, displayName, country, state }: LocalizedFields): LocalizedFields {
  return { name, displayName, country, state };
}

async function storeAreaDetails(lookup: Area, detailsToStore: StoredAreaDetails) {
  const details = detailsToStore as Prisma.InputJsonObject;
  try {
    await prisma.area.upsert({
      where: { id: lookup.id },
      update: { details },
      create: {
        id: lookup.id,
        name: lookup.names?.default ?? lookup.name,
        names: toStoredNames(lookup.names ?? {}),
        countryCode: lookup.countryCode,
        centerLat: lookup.centerLat,
        centerLon: lookup.centerLon,
        details,
      },
    });
  } catch (error) {
    logger.error("Failed to store area details", { areaId: lookup.id, error });
  }
}
