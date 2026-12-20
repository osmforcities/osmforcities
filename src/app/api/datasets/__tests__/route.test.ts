import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { auth } from "@/auth";
import {
  CreationBudgetUsedUpError,
  HumanCheckFailedError,
  getOrCreateDataset,
} from "@/lib/dataset-operations";
import { signedOutCreatesPerHour } from "@/lib/public-datasets";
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

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const request = { areaId: 271110, templateId: "playgrounds", token: "token-1" };
const siteverify = vi.fn<typeof fetch>();

// The refusals getOrCreateDataset makes before creating a Dataset that does not exist yet
const createAfterChecks = async (...args: Parameters<typeof getOrCreateDataset>) => {
  const options = args[3];
  if (options.visit === "signedOutCreate") {
    if (signedOutCreatesPerHour() === 0) throw new CreationBudgetUsedUpError();
    if (!(await options.passesHumanCheck())) throw new HumanCheckFailedError();
  }
  return created(true);
};
const created = (wasCreated: boolean) =>
  ({ dataset: { id: "ds-1" }, wasCreated }) as Awaited<ReturnType<typeof getOrCreateDataset>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PUBLIC_DATASETS", "true");
  vi.stubEnv("ANON_DATASET_CREATE_PER_HOUR", "5");
  vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
  vi.stubGlobal("fetch", siteverify);
  siteverify.mockResolvedValue(Response.json({ success: true }));
  mockGetOrCreate.mockImplementation(createAfterChecks);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/datasets", () => {
  it("creates a Dataset for a signed-out caller", async () => {
    const response = await post(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "ds-1" });
    expect(mockGetOrCreate).toHaveBeenCalledWith(271110, "playgrounds", "en", {
      visit: "signedOutCreate",
      passesHumanCheck: expect.any(Function),
    });
    expect(siteverify).toHaveBeenCalledTimes(1);
    const [url, init] = siteverify.mock.calls[0]!;
    expect(url).toBe(SITEVERIFY_URL);
    expect(Object.fromEntries(init?.body as URLSearchParams)).toEqual({
      secret: "secret-key",
      response: "token-1",
    });
  });

  it("refuses a signed-out caller without a token, without asking the provider", async () => {
    const response = await post({ areaId: 271110, templateId: "playgrounds" });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "human_check_failed" });
    expect(siteverify).not.toHaveBeenCalled();
  });

  it("refuses a signed-out caller whose token the provider rejects", async () => {
    siteverify.mockResolvedValueOnce(
      Response.json({ success: false, "error-codes": ["invalid-input-response"] })
    );

    const response = await post(request);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "human_check_failed" });
  });

  it("refuses a signed-out caller when the provider cannot be reached", async () => {
    siteverify.mockRejectedValueOnce(new TypeError("fetch failed"));

    expect((await post(request)).status).toBe(403);
  });

  it.each([["TURNSTILE_SITE_KEY"], ["TURNSTILE_SECRET_KEY"]])(
    "refuses a signed-out caller without %s configured, as with a zero budget",
    async (key) => {
      vi.stubEnv(key, undefined);

      const response = await post(request);

      expect(response.status).toBe(429);
      expect(siteverify).not.toHaveBeenCalled();
    }
  );

  it("returns an existing Dataset to a signed-out caller without a token", async () => {
    mockGetOrCreate.mockResolvedValueOnce(created(false));

    const response = await post({ areaId: 271110, templateId: "playgrounds" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "ds-1" });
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
    ["a token over 2048 characters", { ...request, token: "x".repeat(2049) }],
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
