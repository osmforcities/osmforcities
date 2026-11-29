import type { GeometryMix } from "@/schemas/dataset";

// Per cell size in metres, the share of points and polygons sitting in a cell another feature already holds
export type CellOverlap = [cellSizeM: number, share: number][];

export type GeometryProfile = {
  pointsPerKm2: number;
  areasPerKm2: number;
  meanAreaKm2?: number;
  polygonsAreMainKind?: boolean;
  cellOverlap?: CellOverlap;
  latitude?: number;
};

// A count over the bbox reads 4 to 20 times lower than the local density on the gallery datasets
const BBOX_TO_LOCAL_DENSITY = 4;
const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LON_AT_EQUATOR = 111.32;

function countPerKm2(count: number, bbox: readonly number[] | null | undefined) {
  if (!bbox || bbox.length !== 4) return 0;
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const midLat = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const km2 =
    (maxLon - minLon) * KM_PER_DEG_LON_AT_EQUATOR * Math.cos(midLat) *
    (maxLat - minLat) * KM_PER_DEG_LAT;
  return count / Math.max(km2, 1);
}

export function geometryProfile(dataset: {
  dataCount: number;
  bbox?: readonly number[] | null;
  stats?: { geometryMix?: GeometryMix } | null;
}): GeometryProfile {
  const mix = dataset.stats?.geometryMix;
  const bbox = dataset.bbox?.length === 4 ? dataset.bbox : null;
  const overBbox = (count: number | undefined) =>
    BBOX_TO_LOCAL_DENSITY * countPerKm2(count ?? dataset.dataCount, bbox);
  return {
    pointsPerKm2: mix?.pointsPerKm2 ?? overBbox(mix?.points),
    areasPerKm2: mix?.areasPerKm2 ?? overBbox(mix?.areas),
    meanAreaKm2: mix?.areas ? mix.areaKm2 / mix.areas : undefined,
    polygonsAreMainKind: mix ? mix.areas > mix.points + mix.lines : undefined,
    cellOverlap: mix?.cellOverlap,
    latitude: bbox ? (bbox[1] + bbox[3]) / 2 : undefined,
  };
}
