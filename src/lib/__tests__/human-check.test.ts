import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { passesHumanCheck } from "../human-check";

vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  })),
}));

const siteverify = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
  vi.stubGlobal("fetch", siteverify);
  siteverify.mockResolvedValue(Response.json({ success: true }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("passesHumanCheck", () => {
  it("passes a token the provider accepts", async () => {
    expect(await passesHumanCheck("token-1")).toBe(true);

    expect(siteverify).toHaveBeenCalledTimes(1);
    const [url, init] = siteverify.mock.calls[0]!;
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(Object.fromEntries(init?.body as URLSearchParams)).toEqual({
      secret: "secret-key",
      response: "token-1",
    });
  });

  it("fails without a token, without asking the provider", async () => {
    expect(await passesHumanCheck(undefined)).toBe(false);
    expect(siteverify).not.toHaveBeenCalled();
  });

  it.each([["TURNSTILE_SITE_KEY"], ["TURNSTILE_SECRET_KEY"]])(
    "fails without %s, without asking the provider",
    async (key) => {
      vi.stubEnv(key, undefined);

      expect(await passesHumanCheck("token-1")).toBe(false);
      expect(siteverify).not.toHaveBeenCalled();
    }
  );

  it("fails a token the provider rejects", async () => {
    siteverify.mockResolvedValueOnce(
      Response.json({ success: false, "error-codes": ["invalid-input-response"] })
    );

    expect(await passesHumanCheck("token-1")).toBe(false);
  });

  it("fails when the provider cannot be reached", async () => {
    siteverify.mockRejectedValueOnce(new TypeError("fetch failed"));

    expect(await passesHumanCheck("token-1")).toBe(false);
  });
});
