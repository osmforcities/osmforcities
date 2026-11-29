import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { NextRequest, NextResponse } from "next/server";
import { isTestAuthEnabled } from "@/lib/test-auth";
import { mockOverpassResponse } from "@/lib/mocks/overpass";
import { featureFetchTally, mockTilerState } from "@/lib/mocks/tiler";

const notFound = () => new NextResponse(null, { status: 404 });

const jsonResponse = (data: unknown) =>
  NextResponse.json(data, {
    headers: {
      "Cache-Control": "no-store",
    },
  });

const elementsResponse = () =>
  jsonResponse(
    mockTilerState().overpassEmpty
      ? { ...mockOverpassResponse, elements: [] }
      : mockOverpassResponse
  );

const countResponse = () => {
  const state = mockTilerState();
  const total = state.overpassEmpty
    ? 0
    : (state.overpassCount ?? mockOverpassResponse.elements.length);
  return jsonResponse({
    version: 0.6,
    generator: "Overpass API",
    elements: [{ type: "count", id: 0, tags: { total: String(total) } }],
  });
};

// Template queries search inside the area; the app's area lookups ask for the relation itself
const searchesInsideArea = (query: string) => query.includes("(area.");

export async function POST(req: NextRequest) {
  if (!isTestAuthEnabled()) return notFound();
  const query = decodeURIComponent(await req.text());
  if (query.includes("out count;")) {
    const state = mockTilerState();
    state.countProbes++;
    while (mockTilerState().countHeld) await setTimeout(200);
    if (state.countTimesOut) return new NextResponse(null, { status: 504 });
    return countResponse();
  }
  if (searchesInsideArea(query)) featureFetchTally.add();
  // A real Overpass result file, for a real tiler to bake (smoke runs only)
  const realData = process.env.MOCK_OVERPASS_DATA_FILE;
  if (realData) {
    return new NextResponse(await readFile(realData), {
      headers: { "Content-Type": "application/json" },
    });
  }
  return elementsResponse();
}

export async function GET() {
  if (!isTestAuthEnabled()) return notFound();
  return elementsResponse();
}
