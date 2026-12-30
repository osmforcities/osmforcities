import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { NominatimBusyError } from "@/lib/nominatim";
import { searchAreas } from "@/lib/nominatim-search";
import { GET } from "../route";

const log = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }));

vi.mock("@/lib/logger", () => ({ createLogger: () => log }));
vi.mock("@/lib/area-details", () => ({ storeAreaLookups: vi.fn() }));
vi.mock("@/lib/nominatim-search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/nominatim-search")>()),
  searchAreas: vi.fn(),
}));

const mockSearchAreas = vi.mocked(searchAreas);

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/areas/search?${query}`));

describe("GET /api/areas/search", () => {
  beforeEach(() => {
    mockSearchAreas.mockReset();
  });

  it("returns the results for the term and language", async () => {
    mockSearchAreas.mockResolvedValue([]);
    const response = await get("q=Paris&lang=pt-BR");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results: [] });
    expect(mockSearchAreas).toHaveBeenCalledWith(
      "Paris",
      "pt-BR",
      expect.objectContaining({ cacheOnly: false })
    );
  });

  it("asks for the cache only with cached=1, and returns null on a miss", async () => {
    mockSearchAreas.mockResolvedValue(null);
    const response = await get("q=Paris&lang=en&cached=1");

    expect(await response.json()).toEqual({ results: null });
    expect(mockSearchAreas).toHaveBeenCalledWith(
      "Paris",
      "en",
      expect.objectContaining({ cacheOnly: true })
    );
  });

  it("falls back to English for an unknown language", async () => {
    mockSearchAreas.mockResolvedValue([]);
    await get("q=Paris&lang=xx");
    expect(mockSearchAreas).toHaveBeenCalledWith("Paris", "en", expect.anything());
  });

  it("rejects a term over 200 characters without searching", async () => {
    const response = await get(`q=${"a".repeat(201)}`);
    expect(response.status).toBe(400);
    expect(mockSearchAreas).not.toHaveBeenCalled();
  });

  it("answers 429 with Retry-After when the search queue is full", async () => {
    mockSearchAreas.mockRejectedValue(new NominatimBusyError(5500));
    const response = await get("q=Paris");

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("6");
  });

  it("answers 502 and logs the error, not the term, when Nominatim fails", async () => {
    const error = new Error("Nominatim API error: 503");
    mockSearchAreas.mockRejectedValue(error);
    const response = await get("q=Paris");
    expect(response.status).toBe(502);
    expect(log.error).toHaveBeenCalledExactlyOnceWith("Area search failed", { error });
  });
});
