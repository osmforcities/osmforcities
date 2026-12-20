import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { MAX_SAVES_PER_USER } from "@/lib/constants";
import { POST } from "../route";

vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "u1" } }),
}));

vi.mock("@/lib/umami", () => ({
  trackEvent: vi.fn(),
  getClientInfo: vi.fn(),
}));

const tx = {
  datasetSave: { count: vi.fn(), create: vi.fn(), update: vi.fn() },
  user: { findUnique: vi.fn(), updateMany: vi.fn() },
};

vi.mock("@/lib/db", () => ({
  prisma: {
    dataset: { findUnique: vi.fn() },
    datasetSave: { findUnique: vi.fn() },
    $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  },
}));

const post = (body?: unknown) =>
  POST(
    new NextRequest("http://localhost/api/datasets/ds-1/save", {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: "ds-1" }) }
  );

const save = { id: "s1", userId: "u1", datasetId: "ds-1", createdAt: new Date() };

const firstBakePending = {
  id: "ds-1",
  dataCount: 60000,
  geojson: null,
  tilesServedJobId: null,
  tilesState: "pending",
};
const archiveServed = { ...firstBakePending, tilesState: "done", tilesServedJobId: "ds-1-1" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TILER_URL", "http://127.0.0.1:8099");
  vi.mocked(prisma.dataset.findUnique).mockResolvedValue(firstBakePending as never);
  vi.mocked(prisma.datasetSave.findUnique).mockResolvedValue(null);
  tx.datasetSave.count.mockResolvedValue(0);
  tx.datasetSave.create.mockResolvedValue(save);
  tx.user.findUnique.mockResolvedValue({ saveLimit: null });
  tx.datasetSave.update.mockResolvedValue(save);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/datasets/[id]/save", () => {
  it("saves with the notify flag when asked", async () => {
    const res = await post({ datasetId: "ds-1", notifyWhenReady: true });

    expect(res.status).toBe(200);
    expect(tx.datasetSave.create).toHaveBeenCalledWith({
      data: { userId: "u1", datasetId: "ds-1", notifyWhenReady: true },
    });
  });

  it("a plain save (no body) leaves the flag off", async () => {
    const res = await post();

    expect(res.status).toBe(200);
    expect(tx.datasetSave.create).toHaveBeenCalledWith({
      data: { userId: "u1", datasetId: "ds-1", notifyWhenReady: false },
    });
  });

  it("turns the flag on for an existing save without charging the quota", async () => {
    vi.mocked(prisma.datasetSave.findUnique).mockResolvedValue(save as never);

    const res = await post({ notifyWhenReady: true });

    expect(res.status).toBe(200);
    expect(tx.datasetSave.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { notifyWhenReady: true },
    });
    expect(tx.datasetSave.create).not.toHaveBeenCalled();
  });

  it("keeps the notify flag on an empty dataset that was never baked", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue({
      ...firstBakePending,
      dataCount: 0,
      tilesState: null,
    } as never);

    const res = await post({ notifyWhenReady: true });

    expect(res.status).toBe(200);
    expect(tx.datasetSave.create).toHaveBeenCalledWith({
      data: { userId: "u1", datasetId: "ds-1", notifyWhenReady: true },
    });
  });

  it("saves without the notify flag once the dataset has its map", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(archiveServed as never);

    const res = await post({ notifyWhenReady: true });

    expect(res.status).toBe(200);
    expect(tx.datasetSave.create).toHaveBeenCalledWith({
      data: { userId: "u1", datasetId: "ds-1", notifyWhenReady: false },
    });
  });

  it("leaves an existing save's flag off once the dataset has its map", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(archiveServed as never);
    vi.mocked(prisma.datasetSave.findUnique).mockResolvedValue(save as never);

    const res = await post({ notifyWhenReady: true });

    expect(res.status).toBe(200);
    expect(tx.datasetSave.update).not.toHaveBeenCalled();
    expect(tx.datasetSave.create).not.toHaveBeenCalled();
  });

  it("a plain save of an already-saved dataset is still a 400", async () => {
    vi.mocked(prisma.datasetSave.findUnique).mockResolvedValue(save as never);

    const res = await post({ datasetId: "ds-1" });

    expect(res.status).toBe(400);
    expect(tx.datasetSave.update).not.toHaveBeenCalled();
  });

  it("a malformed flag is a 400, not a 500", async () => {
    const res = await post({ notifyWhenReady: "yes" });

    expect(res.status).toBe(400);
    expect(tx.datasetSave.create).not.toHaveBeenCalled();
  });

  it("the quota applies unchanged", async () => {
    tx.datasetSave.count.mockResolvedValue(MAX_SAVES_PER_USER);

    const res = await post({ notifyWhenReady: true });

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "save_limit_reached", limit: MAX_SAVES_PER_USER });
    expect(tx.datasetSave.create).not.toHaveBeenCalled();
  });

  it("a user's own save limit replaces the default", async () => {
    tx.datasetSave.count.mockResolvedValue(MAX_SAVES_PER_USER);
    tx.user.findUnique.mockResolvedValue({ saveLimit: 30 });

    const res = await post();
    expect(res.status).toBe(200);

    tx.datasetSave.count.mockResolvedValue(30);
    const full = await post();
    expect(full.status).toBe(403);
    expect(await full.json()).toEqual({ error: "save_limit_reached", limit: 30 });
  });
});

describe("Following turns report emails on", () => {
  const reportsOn = {
    where: { id: "u1", reportsEnabled: false },
    data: { reportsEnabled: true, lastReportSent: expect.any(Date) },
  };

  it("a new follow turns them on and holds the next report a full period", async () => {
    const res = await post();

    expect(res.status).toBe(200);
    expect(tx.user.updateMany).toHaveBeenCalledWith(reportsOn);
  });

  it("asking for the ready email on an existing follow turns them on", async () => {
    vi.mocked(prisma.datasetSave.findUnique).mockResolvedValue(save as never);

    const res = await post({ notifyWhenReady: true });

    expect(res.status).toBe(200);
    expect(tx.user.updateMany).toHaveBeenCalledWith(reportsOn);
  });

  it("asking for the ready email once the map is ready leaves them alone", async () => {
    vi.mocked(prisma.dataset.findUnique).mockResolvedValue(archiveServed as never);
    vi.mocked(prisma.datasetSave.findUnique).mockResolvedValue(save as never);

    const res = await post({ notifyWhenReady: true });

    expect(res.status).toBe(200);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it("a follow refused by the limit leaves them alone", async () => {
    tx.datasetSave.count.mockResolvedValue(MAX_SAVES_PER_USER);

    const res = await post();

    expect(res.status).toBe(403);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it("a repeated follow leaves them alone", async () => {
    vi.mocked(prisma.datasetSave.findUnique).mockResolvedValue(save as never);

    const res = await post();

    expect(res.status).toBe(400);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });
});
