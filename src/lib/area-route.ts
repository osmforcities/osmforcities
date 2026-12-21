import { notFound } from "next/navigation";

// Area.id is a Prisma Int column: a larger id throws in the lookup.
export const MAX_AREA_ID = 2_147_483_647;

export function parseAreaId(areaId: string): number | null {
  if (!/^[1-9]\d*$/.test(areaId)) return null;
  const osmRelationId = Number(areaId);
  return osmRelationId <= MAX_AREA_ID ? osmRelationId : null;
}

export function parseAreaIdOrNotFound(areaId: string): number {
  return parseAreaId(areaId) ?? notFound();
}
