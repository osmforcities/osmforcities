import type { Prisma } from "@prisma/client";
import { datasetTilesPath } from "@/lib/dataset-tiles";
import { geometryProfile, type GeometryProfile } from "@/lib/geometry-profile";
import { readStats } from "@/lib/dataset-stats";
import type { FilterDimension } from "@/lib/filter-dimensions";
import { snapshotClockS } from "@/lib/feature-age";
import { BboxSchema, type Bbox } from "@/types/geojson";

/** A featured row whose first bake is pending or failed has nothing to draw. */
export function featuredHeroWhere(): Prisma.DatasetWhereInput {
  return {
    isFeatured: true,
    dataCount: { gt: 0 },
    tilesServedJobId: { not: null },
  };
}

export type HeroTiles = {
  url: string;
  profile: GeometryProfile;
  bbox: Bbox | null;
  filterDimensions: FilterDimension[];
  ageClockS: number | null;
};

export function heroTiles(dataset: {
  tilesServedJobId: string | null;
  dataCount: number;
  bbox: unknown;
  stats: unknown;
  tilesUpdatedAt: Date | string | null;
}): HeroTiles | null {
  const path = datasetTilesPath(dataset);
  if (!path) return null;
  const stats = readStats(dataset);
  const bbox = BboxSchema.safeParse(dataset.bbox).data ?? null;
  return {
    url: `pmtiles://${path}`,
    profile: geometryProfile({ dataCount: dataset.dataCount, bbox, stats }),
    bbox,
    filterDimensions: stats?.filterDimensions ?? [],
    ageClockS: snapshotClockS(dataset.tilesUpdatedAt),
  };
}
