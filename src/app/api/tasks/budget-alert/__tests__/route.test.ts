import { describe, it, expect, beforeEach, vi } from "vitest";
import type { NextRequest } from "next/server";
import { POST } from "../route";
import { HOUR_MS, MINUTE_MS } from "@/lib/time";

vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  })),
}));

vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));

vi.mock("@/lib/db", () => ({
  prisma: {
    dataset: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
  },
}));

import { sendEmail } from "@/lib/email";
import { prisma } from "@/lib/db";

const mockSendEmail = vi.mocked(sendEmail);
const mockDatasets = vi.mocked(prisma.dataset.findMany);
const mockUsers = vi.mocked(prisma.user.findMany);

const admins = [{ email: "a@example.com" }, { email: "b@example.com" }];

function createdInHours(hours: number, perHour: number) {
  const now = Date.now();
  return Array.from({ length: hours }, (_, hour) =>
    Array.from({ length: perHour }, (_, i) => ({
      createdAt: new Date(now - hour * HOUR_MS - (i + 1) * MINUTE_MS),
    }))
  ).flat();
}

function request(secret = "test-secret") {
  return new Request("http://localhost/api/tasks/budget-alert", {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
  }) as unknown as NextRequest;
}

describe("/api/tasks/budget-alert", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("CRON_ROUTE_SECRET", "test-secret");
    vi.stubEnv("ANON_DATASET_CREATE_PER_HOUR", "2");
    vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
    mockUsers.mockResolvedValue(admins as never);
  });

  it("returns 401 with a wrong secret", async () => {
    const response = await POST(request("wrong"));
    expect(response.status).toBe(401);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("sends no email below 3 saturated hours", async () => {
    mockDatasets.mockResolvedValue(createdInHours(2, 2) as never);

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect((await response.json()).data.saturatedHours).toBe(2);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("emails each admin once at 3 saturated hours, naming the hours and the budget", async () => {
    mockDatasets.mockResolvedValue(createdInHours(3, 2) as never);

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mockSendEmail).toHaveBeenCalledTimes(2);
    expect(mockSendEmail.mock.calls.map(([email]) => email.to)).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
    const [{ subject, text }] = mockSendEmail.mock.calls[0];
    expect(subject).toContain("3 hours");
    expect(text).toContain("3 of the last 24 hours");
    expect(text).toContain("2 new Datasets per hour");
  });

  it("still emails the other admins when one send fails", async () => {
    mockDatasets.mockResolvedValue(createdInHours(3, 2) as never);
    mockSendEmail.mockRejectedValueOnce(new Error("Postmark down"));

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mockSendEmail).toHaveBeenCalledTimes(2);
    expect((await response.json()).data).toMatchObject({ emailsSent: 1, emailsFailed: 1 });
  });

  it.each([["unset", undefined], ["zero", "0"]])(
    "sends no email with the budget %s",
    async (_, budget) => {
      vi.stubEnv("ANON_DATASET_CREATE_PER_HOUR", budget);
      mockDatasets.mockResolvedValue(createdInHours(24, 5) as never);

      const response = await POST(request());

      expect(response.status).toBe(200);
      expect(mockSendEmail).not.toHaveBeenCalled();
    }
  );

  it("sends no email without the human check keys, since signed-out visitors create nothing", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", undefined);
    mockDatasets.mockResolvedValue(createdInHours(24, 5) as never);

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
