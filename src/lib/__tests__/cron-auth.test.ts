import { describe, it, expect, beforeEach, vi } from "vitest";
import { cronSecretError } from "../cron-auth";

vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  })),
}));

function request(authorization?: string) {
  return new Request("http://localhost/api/tasks/x", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  });
}

describe("cronSecretError", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("CRON_ROUTE_SECRET", "secret");
  });

  it("accepts the right secret", () => {
    expect(cronSecretError(request("Bearer secret"))).toBeNull();
  });

  it("returns 401 without a Bearer header", async () => {
    const response = cronSecretError(request());
    expect(response?.status).toBe(401);
    expect((await response?.json()).error).toBe("Missing or invalid authorization header");
  });

  it.each([["wrong", "Bearer wrong"], ["longer", "Bearer secret-and-more"]])(
    "returns 401 with a %s secret",
    async (_, authorization) => {
      const response = cronSecretError(request(authorization));
      expect(response?.status).toBe(401);
      expect((await response?.json()).error).toBe("Invalid secret");
    }
  );

  it("returns 500 when CRON_ROUTE_SECRET is not set", async () => {
    vi.stubEnv("CRON_ROUTE_SECRET", "");
    const response = cronSecretError(request("Bearer secret"));
    expect(response?.status).toBe(500);
    expect((await response?.json()).error).toBe("Server configuration error");
  });
});
