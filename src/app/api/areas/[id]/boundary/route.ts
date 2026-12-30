import { NextRequest, NextResponse } from "next/server";
import { getAreaBoundary } from "@/lib/area-boundary";
import { parseAreaId } from "@/lib/area-route";
import { createLogger } from "@/lib/logger";

const log = createLogger("api/areas/boundary");

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const areaId = parseAreaId(id);

    if (areaId === null) {
      return NextResponse.json({ error: "Invalid area id" }, { status: 400 });
    }

    const boundary = await getAreaBoundary(areaId);

    if (!boundary) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json(boundary, {
      headers: {
        "Cache-Control":
          "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    log.error("Error fetching area boundary", { error });
    return NextResponse.json({ error: "Failed to fetch boundary" }, { status: 500 });
  }
}
