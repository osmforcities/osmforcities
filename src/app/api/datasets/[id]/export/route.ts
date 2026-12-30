import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { pulledGeojsonPath } from "@/lib/tiler/client";
import { trackEvent, getClientInfo } from "@/lib/umami";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { attachmentDisposition } from "@/lib/attachment-filename";
import { createLogger } from "@/lib/logger";

const log = createLogger("api/datasets/export");

async function geojsonBody(dataset: {
  id: string;
  tilesServedJobId: string | null;
}): Promise<BodyInit | null> {
  const file = await pulledGeojsonPath(dataset.tilesServedJobId);
  if (file) return Readable.toWeb(createReadStream(file)) as ReadableStream;
  // Rows baked before the bake wrote a GeoJSON file
  const row = await prisma.dataset.findUnique({
    where: { id: dataset.id },
    select: { geojson: true },
  });
  return row?.geojson ? JSON.stringify(row.geojson) : null;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const dataset = await prisma.dataset.findUnique({
      where: { id },
      select: {
        id: true,
        tilesServedJobId: true,
        cityName: true,
        template: { select: { name: true } },
      },
    });

    const body = dataset ? await geojsonBody(dataset) : null;
    if (!dataset || !body) {
      return NextResponse.json(
        { error: "Dataset or GeoJSON not found" },
        { status: 404 }
      );
    }

    // Await inline (not after()): after() callbacks in this route handler were
    // unreliable and the download event was dropped. Save/unsave await inline and
    // land reliably; match that. The event fetch is bounded to 5s and never throws.
    await trackEvent(
      ANALYTICS_EVENTS.DATASET_DOWNLOAD,
      `/datasets/${id}/download`,
      getClientInfo(_request.headers),
    );

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/geo+json",
        "Content-Disposition": attachmentDisposition(
          `${dataset.template.name}-${dataset.cityName}.geojson`
        ),
        // No Cache-Control on purpose: a cached response never reaches the
        // origin, so the DATASET_DOWNLOAD event above would go unrecorded.
      },
    });
  } catch (error) {
    log.error("Error exporting dataset GeoJSON", { error });
    return NextResponse.json(
      { error: "Failed to export dataset" },
      { status: 500 }
    );
  }
}
