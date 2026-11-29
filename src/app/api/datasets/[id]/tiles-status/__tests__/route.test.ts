import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getTileJob } from "@/lib/tiler/client";
import { reconcileDataset } from "@/lib/tiler/poll";
import { GET } from "../route";

vi.mock("@/lib/db", () => ({
  prisma: {
    dataset: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/tiler/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tiler/client")>()),
  getTileJob: vi.fn(),
}));

vi.mock("@/lib/tiler/poll", () => ({
  reconcileDataset: vi.fn(),
}));

vi.mock("@/lib/dataset-count-probe", () => ({
  resumeCountProbeIfDue: vi.fn(),
}));
import { resumeCountProbeIfDue } from "@/lib/dataset-count-probe";

const row = (overrides: Record<string, unknown> = {}) => ({
  id: "ds-1",
  tilesJobId: "ds-1-100",
  tilesState: "pending",
  tilesServedJobId: null,
  tilesError: null,
  dataCount: 12,
  consecutiveFailures: 0,
  ...overrides,
});

function get(id = "ds-1") {
  return GET(
    new NextRequest(`http://localhost:3000/api/datasets/${id}/tiles-status`),
    { params: Promise.resolve({ id }) }
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TILER_URL", "http://127.0.0.1:8099");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/datasets/[id]/tiles-status", () => {
  it("404s on an unknown dataset", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(null as never);
    const response = await get("nope");
    expect(response.status).toBe(404);
  });

  it("returns done for a dataset whose tiles are already pulled", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(
      row({ tilesState: "done", tilesServedJobId: "ds-1-100" }) as never
    );
    expect(await (await get()).json()).toEqual({ state: "done" });
    expect(getTileJob).not.toHaveBeenCalled();
  });

  it("returns failed without the operator-only tiler error", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(
      row({ tilesState: "failed", tilesError: "too_large: out of memory" }) as never
    );
    expect(await (await get()).json()).toEqual({ state: "failed" });
  });

  it("returns none when the count found nothing to bake", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(
      row({ tilesState: null, tilesJobId: null, dataCount: 0 }) as never
    );
    expect(await (await get()).json()).toEqual({ state: "none" });
  });

  describe("a counting dataset", () => {
    const counting = row({
      tilesState: "counting",
      tilesJobId: null,
      lastAttempted: new Date(),
      consecutiveFailures: 0,
    });

    it("reports the counting stage while its probe runs", async () => {
      vi.mocked(prisma.dataset.findUnique).mockResolvedValue(counting as never);
      vi.mocked(resumeCountProbeIfDue).mockResolvedValueOnce(true);
      expect(await (await get()).json()).toEqual({ state: "pending", stage: "counting" });
      expect(resumeCountProbeIfDue).toHaveBeenCalledWith(counting);
    });

    it("reports a probe failed by an Overpass 5xx so the page swaps to the count-failed screen", async () => {
      const overpassError = { ...counting, consecutiveFailures: 1 };
      vi.mocked(prisma.dataset.findUnique).mockResolvedValue(overpassError as never);
      vi.mocked(resumeCountProbeIfDue).mockResolvedValueOnce(false);
      expect(await (await get()).json()).toEqual({ state: "failed" });
    });
  });

  it("reports done without touching the tiler when it is disabled, so the page shows the stored features", async () => {
    vi.stubEnv("TILER_URL", "");
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(row() as never);
    expect(await (await get()).json()).toEqual({ state: "done" });
    expect(getTileJob).not.toHaveBeenCalled();
  });

  it("reconciles a done job inline and reports done", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(row() as never);
    vi.mocked(getTileJob).mockResolvedValue({ id: "ds-1-100", state: "done" });
    vi.mocked(reconcileDataset).mockResolvedValue({ outcome: "completed" });

    expect(await (await get()).json()).toEqual({ state: "done" });
    expect(reconcileDataset).toHaveBeenCalledWith(
      { id: "ds-1", tilesJobId: "ds-1-100" },
      { id: "ds-1-100", state: "done" }
    );
  });

  it("reports failed without the reconcile's error when it fails the job", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(row() as never);
    vi.mocked(getTileJob).mockResolvedValue({
      id: "ds-1-100",
      state: "failed",
    });
    vi.mocked(reconcileDataset).mockResolvedValue({
      outcome: "failed",
      error: "too_large: refused",
    });

    expect(await (await get()).json()).toEqual({ state: "failed" });
  });

  it("passes stage and progress through for a running job", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(row() as never);
    vi.mocked(getTileJob).mockResolvedValue({
      id: "ds-1-100",
      state: "fetching",
      startedAt: "2026-11-28T10:00:00Z",
      progress: { stage: "fetching", bytes: 1048576 },
    });
    vi.mocked(reconcileDataset).mockResolvedValue({ outcome: "pending" });

    expect(await (await get()).json()).toEqual({
      state: "pending",
      stage: "fetching",
      progress: { stage: "fetching", bytes: 1048576 },
      startedAt: "2026-11-28T10:00:00Z",
    });
  });

  it("treats a tiler error as transient and stays pending", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(row() as never);
    vi.mocked(getTileJob).mockRejectedValue(new Error("ECONNREFUSED"));

    expect(await (await get()).json()).toEqual({ state: "pending" });
  });
});
