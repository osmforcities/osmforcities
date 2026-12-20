import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { CreationBudgetUsedUpError, getOrCreateDataset } from "@/lib/dataset-operations";
import { POST } from "../route";

vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/dataset-operations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dataset-operations")>();
  return { ...actual, getOrCreateDataset: vi.fn() };
});

const mockGetOrCreate = vi.mocked(getOrCreateDataset);

const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/datasets", {
      method: "POST",
      body: JSON.stringify(body),
    })
  );

const request = { areaId: 271110, templateId: "playgrounds" };
const created = (wasCreated: boolean) =>
  ({ dataset: { id: "ds-1" }, wasCreated }) as Awaited<ReturnType<typeof getOrCreateDataset>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PUBLIC_DATASETS", "true");
  mockGetOrCreate.mockResolvedValue(created(true));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/datasets", () => {
  it("creates a Dataset for a signed-out caller", async () => {
    const response = await post(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "ds-1" });
    expect(mockGetOrCreate).toHaveBeenCalledWith(271110, "playgrounds", "en", {
      visit: "signedOutCreate",
    });
  });

  it("refuses a signed-out caller once the budget is used up", async () => {
    mockGetOrCreate.mockRejectedValueOnce(new CreationBudgetUsedUpError());

    const response = await post(request);

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "creation_budget_used_up" });
  });

  it("returns an existing Dataset on a repeat request", async () => {
    mockGetOrCreate.mockResolvedValueOnce(created(false));

    const first = await post(request);
    const repeat = await post(request);

    expect(first.status).toBe(200);
    expect(repeat.status).toBe(200);
    expect(await repeat.json()).toEqual({ id: "ds-1" });
  });

  it.each([["false"], [undefined]])(
    "refuses a signed-out caller with the flag %s",
    async (flag) => {
      vi.stubEnv("PUBLIC_DATASETS", flag);

      const response = await post(request);

      expect(response.status).toBe(401);
      expect(mockGetOrCreate).not.toHaveBeenCalled();
    }
  );

  it("creates for a signed-in caller with the flag off", async () => {
    vi.stubEnv("PUBLIC_DATASETS", "false");
    vi.mocked(auth).mockResolvedValueOnce({ user: { id: "u1" } } as never);

    const response = await post(request);

    expect(response.status).toBe(200);
    expect(mockGetOrCreate).toHaveBeenCalledWith(271110, "playgrounds", "en", {
      visit: "signedIn",
    });
  });

  it.each([
    ["a non-numeric Area", { ...request, areaId: "abc" }],
    ["a negative Area", { ...request, areaId: -1 }],
    ["an invalid Template id", { ...request, templateId: "../etc" }],
    ["no body fields", {}],
  ])("rejects %s", async (_, body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    expect(mockGetOrCreate).not.toHaveBeenCalled();
  });

  it.each([
    ["Template not found: playgrounds"],
    ["Template is not active: playgrounds"],
    ["Template is deprecated: playgrounds"],
    ["Area not found: 271110"],
  ])("answers 404 on %s", async (message) => {
    mockGetOrCreate.mockRejectedValueOnce(new Error(message));

    expect((await post(request)).status).toBe(404);
  });

  it("answers 500 when creation fails", async () => {
    mockGetOrCreate.mockRejectedValueOnce(new Error("Failed to fetch area data: 271110"));

    expect((await post(request)).status).toBe(500);
  });
});
