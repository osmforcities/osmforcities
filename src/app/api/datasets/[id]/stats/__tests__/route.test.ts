import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { siteUrl } from "@/lib/urls";
import { GET } from "../route";

vi.mock("@/lib/db", () => ({ prisma: { dataset: { findFirst: vi.fn() } } }));

const NOW = new Date("2026-12-30T12:00:00.000Z");

const publicRow = {
  id: "ds-1",
  templateId: "bicycle-parking",
  areaId: 5400890,
  isFeatured: false,
  bbox: [-9.23, 38.69, -9.09, 38.8],
  dataCount: 12345,
  lastChecked: new Date("2026-12-30T06:00:00.000Z"),
  lastEditedAt: new Date("2026-12-28T09:30:00.000Z"),
  tilesState: "done",
  tilesServedJobId: "ds-1-100",
  tilesError: null,
  consecutiveFailures: 0,
  template: { name: "Bicycle parking" },
  area: { name: "Lisboa", names: { en: "Lisbon", default: "Lisboa" } },
  stats: {
    editorsCount: 321,
    changesetsCount: 654,
    elementVersionsCount: 20000,
    editors: ["a mapper"],
    editRecencyBands: [1000, 2000, 3000, 6345],
    tagCounts: [{ key: "capacity", count: 9000 }],
    geometryMix: {
      points: 12000,
      lines: 45,
      areas: 300,
      lineKm: 1.25,
      areaKm2: 0.5,
      cellOverlap: [[1, 2]],
    },
  },
};

function stored(overrides: Record<string, unknown> = {}) {
  vi.mocked(prisma.dataset.findFirst).mockResolvedValue({ ...publicRow, ...overrides } as never);
}

function get(id = "ds-1") {
  return GET(new NextRequest(`http://localhost:3000/api/datasets/${id}/stats`), {
    params: Promise.resolve({ id }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW });
  vi.stubEnv("PUBLIC_DATASETS", "true");
  vi.stubEnv("TILER_URL", "http://127.0.0.1:8099");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("GET /api/datasets/[id]/stats", () => {
  it("returns the stored stats of a public dataset, exact and without anything else on the row", async () => {
    stored();
    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: "ds-1",
      template: { id: "bicycle-parking", name: "Bicycle parking" },
      area: { id: 5400890, name: "Lisbon" },
      bbox: [-9.23, 38.69, -9.09, 38.8],
      url: `${siteUrl()}/en/area/5400890/dataset/bicycle-parking`,
      lastChecked: "2026-12-30T06:00:00.000Z",
      lastEdited: "2026-12-28T09:30:00.000Z",
      featureCount: 12345,
      editorsCount: 321,
      changesetsCount: 654,
      tagCounts: [{ key: "capacity", count: 9000 }],
      geometryMix: { points: 12000, lines: 45, areas: 300, lineKm: 1.25, areaKm2: 0.5 },
      editRecencyBands: { band90d: 1000, band90dTo1y: 2000, band1yTo2y: 3000, band2yPlus: 6345 },
      license: "https://opendatacommons.org/licenses/odbl/1-0/",
      source: { name: "OpenStreetMap", url: "https://www.openstreetmap.org/" },
    });
  });

  it("returns null for stats an empty dataset never stored", async () => {
    stored({ dataCount: 0, tilesState: null, tilesServedJobId: null, bbox: null, lastEditedAt: null, stats: null });
    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      featureCount: 0,
      bbox: null,
      lastEdited: null,
      editorsCount: null,
      changesetsCount: null,
      tagCounts: null,
      geometryMix: null,
      editRecencyBands: null,
    });
  });

  it("asks only for an active dataset of a live template, and never for the stored features", async () => {
    stored();
    await get();

    const query = vi.mocked(prisma.dataset.findFirst).mock.calls[0][0];
    expect(query?.where).toEqual({
      id: "ds-1",
      isActive: true,
      template: { isActive: true, deprecatesAt: null },
    });
    expect(query?.select).not.toHaveProperty("geojson");
    expect(query?.select).not.toHaveProperty("user");
    expect(query?.select).not.toHaveProperty("savedBy");
  });

  it("answers private, missing and never-updated datasets with the same 404", async () => {
    const answer = async () => {
      const response = await get();
      return {
        status: response.status,
        body: await response.text(),
        headers: Object.fromEntries(response.headers),
      };
    };

    vi.mocked(prisma.dataset.findFirst).mockResolvedValue(null);
    const missing = await answer();
    expect(missing).toMatchObject({
      status: 404,
      body: JSON.stringify({ error: "Not found" }),
      headers: { "cache-control": "no-store" },
    });

    stored({ lastChecked: null });
    expect(await answer()).toEqual(missing);

    stored({ tilesState: "pending", tilesServedJobId: null, stats: null });
    expect(await answer()).toEqual(missing);

    vi.stubEnv("PUBLIC_DATASETS", "false");
    stored();
    expect(await answer()).toEqual(missing);
  });

  it("serves a featured dataset with public datasets off", async () => {
    vi.stubEnv("PUBLIC_DATASETS", "false");
    stored({ isFeatured: true });
    expect((await get()).status).toBe(200);
  });

  it.each([
    ["long before the next refresh", "2026-12-30T06:00:00.000Z", 600],
    ["five minutes before the next refresh", "2026-12-29T12:05:00.000Z", 300],
    ["past the refresh interval", "2026-12-01T00:00:00.000Z", 60],
  ])("caches %s for a bounded time", async (_, lastChecked, seconds) => {
    stored({ lastChecked: new Date(lastChecked) });
    expect((await get()).headers.get("cache-control")).toBe(`public, max-age=${seconds}`);
  });

  it("answers 500 without the cause when the lookup fails", async () => {
    vi.mocked(prisma.dataset.findFirst).mockRejectedValue(new Error("db down"));
    const response = await get();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
  });
});
