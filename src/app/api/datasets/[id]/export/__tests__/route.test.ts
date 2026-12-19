import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { trackEvent } from "@/lib/umami";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { auth } from "@/auth";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { dataset: { findUnique: vi.fn() } } }));
vi.mock("@/lib/umami", () => ({
  trackEvent: vi.fn(),
  getClientInfo: vi.fn(),
}));

import { GET } from "../route";

const FILE_GEOJSON = '{"type":"FeatureCollection","features":[{"id":"node/1"}]}';
const COLUMN_GEOJSON = { type: "FeatureCollection", features: [{ id: "node/2" }] };

const row = {
  id: "ds-1",
  tilesServedJobId: "ds-1-100",
  cityName: "São Paulo",
  template: { name: "Bike lanes" },
};

const call = () =>
  GET(new NextRequest("http://localhost:3000/api/datasets/ds-1/export"), {
    params: Promise.resolve({ id: "ds-1" }),
  });

let dir: string;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "u-1" } } as never);
  dir = await mkdtemp(path.join(tmpdir(), "export-test-"));
  vi.stubEnv("TILES_DIR", dir);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("GET /api/datasets/[id]/export", () => {
  it("answers 401 without a session, and records nothing", async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);

    const res = await call();

    expect(res.status).toBe(401);
    expect(prisma.dataset.findUnique).not.toHaveBeenCalled();
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("streams the served bake's GeoJSON file and records the download", async () => {
    await writeFile(path.join(dir, "ds-1-100.geojson"), FILE_GEOJSON);
    vi.mocked(prisma.dataset.findUnique).mockResolvedValueOnce(row as never);

    const res = await call();

    expect(res.status).toBe(200);
    expect(await res.text()).toBe(FILE_GEOJSON);
    expect(res.headers.get("Content-Type")).toBe("application/geo+json");
    expect(res.headers.get("Content-Disposition")).toBe(
      "attachment; filename=\"Bike_lanes-Sao_Paulo.geojson\"; filename*=UTF-8''Bike_lanes-S%C3%A3o_Paulo.geojson"
    );
    expect(trackEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.DATASET_DOWNLOAD,
      "/datasets/ds-1/download",
      undefined
    );
    expect(prisma.dataset.findUnique).toHaveBeenCalledTimes(1);
  });

  it("falls back to the stored column when the bake has no file", async () => {
    vi.mocked(prisma.dataset.findUnique)
      .mockResolvedValueOnce(row as never)
      .mockResolvedValueOnce({ geojson: COLUMN_GEOJSON } as never);

    const res = await call();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(COLUMN_GEOJSON);
    expect(trackEvent).toHaveBeenCalledTimes(1);
  });

  it("answers 404 with neither a file nor the column, and records nothing", async () => {
    vi.mocked(prisma.dataset.findUnique)
      .mockResolvedValueOnce(row as never)
      .mockResolvedValueOnce({ geojson: null } as never);

    const res = await call();

    expect(res.status).toBe(404);
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown dataset", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValueOnce(null);

    expect((await call()).status).toBe(404);
  });
});
