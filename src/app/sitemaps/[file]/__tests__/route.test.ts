import { describe, it, expect, vi } from "vitest";
import { GET } from "../route";

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/db", () => ({
  prisma: {
    dataset: { count: vi.fn().mockResolvedValue(0) },
    area: { count: vi.fn().mockResolvedValue(0) },
  },
}));

function get(file: string) {
  return GET(new Request(`http://localhost/sitemaps/${file}`), { params: Promise.resolve({ file }) });
}

describe("GET /sitemaps/[file]", () => {
  it("serves a sitemap file as XML", async () => {
    const response = await get("static.xml");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/xml");
    expect(await response.text()).toContain("<urlset");
  });

  it("returns 404 for a name without .xml or a file that does not exist", async () => {
    expect((await get("static")).status).toBe(404);
    expect((await get("datasets-1.xml")).status).toBe(404);
  });
});
