import type { Prisma } from "@prisma/client";
import { datasetTilesPath } from "@/lib/dataset-tiles";
import { geometryProfile } from "@/lib/geometry-profile";
import { readStats } from "@/lib/dataset-stats";
import type { FilterDimension } from "@/lib/filter-dimensions";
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
  pointsPerKm2: number;
  bbox: Bbox | null;
  filterDimensions: FilterDimension[];
};

export function heroTiles(dataset: {
  tilesServedJobId: string | null;
  dataCount: number;
  bbox: unknown;
  stats: unknown;
}): HeroTiles | null {
  const path = datasetTilesPath(dataset);
  if (!path) return null;
  const stats = readStats(dataset);
  const bbox = BboxSchema.safeParse(dataset.bbox).data ?? null;
  return {
    url: `pmtiles://${path}`,
    pointsPerKm2: geometryProfile({ dataCount: dataset.dataCount, bbox, stats })
      .pointsPerKm2,
    bbox,
    filterDimensions: stats?.filterDimensions ?? [],
  };
}
