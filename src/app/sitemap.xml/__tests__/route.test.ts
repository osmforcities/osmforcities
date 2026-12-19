import { describe, it, expect, vi } from "vitest";
import { GET } from "../route";

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/db", () => ({
  prisma: {
    dataset: { count: vi.fn().mockResolvedValue(0) },
    area: { count: vi.fn().mockResolvedValue(0) },
  },
}));

describe("GET /sitemap.xml", () => {
  it("serves the sitemap index as XML", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/xml");
    expect(await response.text()).toContain("<sitemapindex");
  });
});
