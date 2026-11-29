import { prisma } from "@/lib/db";
import { getAreaDetailsById } from "@/lib/nominatim";
import { resolveTemplate } from "@/lib/template-resolver";
import { resolveTemplateForLocale } from "@/lib/template-locale";
import { fetchOsmRelationData } from "@/lib/area-boundary";
import { refreshAreaInfoIfStale, resolveAreaCenter } from "@/lib/area-refresh";
import { mergeAreaNames, toStoredNames } from "@/lib/area-name";
import { Prisma } from "@prisma/client";
import { tilerEnabled } from "@/lib/tiler/client";
import { startCountProbe } from "@/lib/dataset-count-probe";
import { trackEvent } from "@/lib/umami";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { createLogger } from "@/lib/logger";

const logger = createLogger("dataset-operations");

export type DatasetCreationResult = {
  dataset: NonNullable<Awaited<ReturnType<typeof getDatasetWithDetails>>>;
  wasCreated: boolean;
};

export async function getOrCreateDataset(
  areaId: number,
  templateIdentifier: string,
  locale: string,
  options?: { allowCreate?: boolean }
): Promise<DatasetCreationResult> {
  const template = await resolveTemplate(templateIdentifier);
  if (!template) {
    throw new Error(`Template not found: ${templateIdentifier}`);
  }

  if (!template.isActive) {
    throw new Error(`Template is not active: ${templateIdentifier}`);
  }

  if (template.deprecatesAt) {
    throw new Error(`Template is deprecated: ${templateIdentifier}`);
  }

  let dataset = await getDatasetWithDetails(areaId, template.id, locale);

  if (dataset) {
    void refreshAreaInfoIfStale(dataset.area);
    return { dataset, wasCreated: false };
  }

  // Anonymous visits (public featured pages) must never create datasets,
  // even if the row disappears between the page's featured check and this
  // fetch — the invariant is enforced here, where creation happens
  if (options?.allowCreate === false) {
    throw new Error(`Dataset not found: ${templateIdentifier}`);
  }

  if (!tilerEnabled()) {
    throw new Error("New datasets need a tiler, and none is configured.");
  }

  dataset = await createDatasetWithArea(areaId, template, locale);
  return { dataset, wasCreated: true };
}

// The detail-page shape, used by both the read and
// the on-demand create below. Distinct from the card-select in
// dataset-section-select and consumed only in this module.
const DATASET_DETAIL_SELECT = {
  id: true,
  templateId: true,
  areaId: true,
  cityName: true,
  bbox: true,
  dataCount: true,
  lastChecked: true,
  stats: true,
  createdAt: true,
  updatedAt: true,
  isActive: true,
  isFeatured: true,
  tilesState: true,
  tilesJobId: true,
  tilesServedJobId: true,
  // Picks the failed screen on the server; DatasetSchema drops it before the
  // client sees the dataset
  tilesError: true,
  // The retry wait of a failed first bake, also server-only
  lastAttempted: true,
  consecutiveFailures: true,
  template: {
    select: {
      id: true,
      name: true,
      description: true,
      category: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
      tags: true,
      filterableTags: true,
      defaultView: true,
      translations: {
        select: {
          locale: true,
          name: true,
          description: true,
        },
      },
    },
  },
  area: {
    select: {
      id: true,
      name: true,
      names: true,
      countryCode: true,
      bounds: true,
      centerLat: true,
      centerLon: true,
      refreshedAt: true,
    },
  },
  user: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
  savedBy: {
    select: {
      id: true,
      userId: true,
      createdAt: true,
    },
  },
} as const;

export async function getDatasetWithDetails(areaId: number, templateId: string, locale: string) {
  const dataset = await prisma.dataset.findFirst({
    where: {
      areaId,
      templateId,
      isActive: true,
    },
    select: DATASET_DETAIL_SELECT,
  });

  if (!dataset) {
    return null;
  }

  // Resolve template translations for the given locale
  const resolvedTemplate = resolveTemplateForLocale(dataset.template, locale);

  return {
    ...dataset,
    hasGeojson: await hasStoredGeojson(dataset.id),
    template: resolvedTemplate,
  };
}

// A null check, so the stored FeatureCollection is never read
async function hasStoredGeojson(id: string): Promise<boolean> {
  const count = await prisma.dataset.count({
    where: { id, geojson: { not: Prisma.AnyNull } },
  });
  return count > 0;
}

const AREA_FOR_CREATE_SELECT = {
  id: true,
  name: true,
  bounds: true,
  refreshedAt: true,
} as const;

async function createDatasetWithArea(
  areaId: number,
  template: NonNullable<Awaited<ReturnType<typeof resolveTemplate>>>,
  locale: string
) {
  let area = await prisma.area.findUnique({
    where: { id: areaId },
    select: AREA_FOR_CREATE_SELECT,
  });

  if (area) {
    area = await refreshAreaInfoIfStale(area);
  }

  if (!area) {
    try {
      const [osmData, areaDetails] = await Promise.all([
        fetchOsmRelationData(areaId),
        getAreaDetailsById(areaId).catch(() => null),
      ]);

      if (!osmData && !areaDetails) {
        throw new Error(`Area not found: ${areaId}`);
      }

      // City OSM relations don't carry ISO3166 tags — Nominatim is the
      // only reliable source for country code.
      const center = resolveAreaCenter(osmData, areaDetails);
      const mergedNames = mergeAreaNames(areaDetails?.names, osmData?.names);
      const shared = {
        countryCode: areaDetails?.countryCode ?? null,
        centerLat: center?.centerLat ?? null,
        centerLon: center?.centerLon ?? null,
        refreshedAt: new Date(),
        names: toStoredNames(mergedNames),
      };

      const data = osmData
        ? {
            ...shared,
            name: osmData.name,
            bounds: osmData.bounds,
            geojson: JSON.parse(JSON.stringify(osmData.convertedGeojson)),
          }
        : {
            ...shared,
            name: areaDetails!.name,
            bounds: areaDetails!.boundingBox
              ? JSON.stringify(areaDetails!.boundingBox)
              : null,
            geojson: Prisma.JsonNull,
          };

      area = await prisma.area.upsert({
        where: { id: areaId },
        update: data,
        create: { id: areaId, ...data },
        select: AREA_FOR_CREATE_SELECT,
      });
    } catch (error) {
      logger.error("Failed to fetch area data", { areaId, error });
      throw new Error(`Failed to fetch area data: ${areaId}`);
    }
  }

  return createCountingDataset(area, template, locale);
}

async function createCountingDataset(
  area: { id: number; name: string },
  template: NonNullable<Awaited<ReturnType<typeof resolveTemplate>>>,
  locale: string
) {
  const claimedAt = new Date();
  let dataset;
  try {
    dataset = await prisma.dataset.create({
      data: {
        templateId: template.id,
        areaId: area.id,
        cityName: area.name,
        isActive: true,
        tilesState: "counting",
        lastAttempted: claimedAt,
      },
      select: DATASET_DETAIL_SELECT,
    });
  } catch (error) {
    const createdByConcurrentVisit =
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002";
    if (createdByConcurrentVisit) {
      const existing = await getDatasetWithDetails(area.id, template.id, locale);
      if (existing) return existing;
    }
    throw error;
  }

  startCountProbe(dataset.id, claimedAt);
  await trackEvent(ANALYTICS_EVENTS.DATASET_CREATE, `/datasets/${dataset.id}/create`);

  return {
    ...dataset,
    hasGeojson: false,
    template: resolveTemplateForLocale(dataset.template, locale),
  };
}

export async function datasetExists(
  areaId: number,
  templateIdentifier: string
): Promise<boolean> {
  const template = await resolveTemplate(templateIdentifier);
  if (!template) {
    return false;
  }

  const count = await prisma.dataset.count({
    where: {
      areaId,
      templateId: template.id,
      isActive: true,
    },
  });

  return count > 0;
}

export async function getDatasetMetadata(
  areaId: number,
  templateIdentifier: string,
  locale: string
) {
  const template = await resolveTemplate(templateIdentifier);
  if (!template) {
    return null;
  }

  const dataset = await prisma.dataset.findFirst({
    where: {
      areaId,
      templateId: template.id,
      isActive: true,
    },
    select: {
      id: true,
      cityName: true,
      dataCount: true,
      lastChecked: true,
      createdAt: true,
      updatedAt: true,
      template: {
        select: {
          id: true,
          name: true,
          description: true,
          category: true,
          tags: true,
          filterableTags: true,
          translations: true,
        },
      },
      area: {
        select: {
          id: true,
          name: true,
          countryCode: true,
        },
      },
      _count: {
        select: {
          savedBy: true,
        },
      },
    },
  });

  if (!dataset) {
    return null;
  }

  // Resolve template translations for the given locale
  const resolvedTemplate = resolveTemplateForLocale(dataset.template, locale);

  return {
    ...dataset,
    template: resolvedTemplate,
  };
}
