import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { getAreaBoundary } from "@/lib/area-boundary";
import { GET } from "../route";

vi.mock("@/lib/area-boundary", () => ({ getAreaBoundary: vi.fn() }));

const mockGetAreaBoundary = vi.mocked(getAreaBoundary);

const get = (id: string) =>
  GET(new NextRequest(`http://localhost/api/areas/${id}/boundary`), {
    params: Promise.resolve({ id }),
  });

describe("GET /api/areas/[id]/boundary", () => {
  beforeEach(() => {
    mockGetAreaBoundary.mockReset();
  });

  it.each(["0", "-5", "12abc", "2147483648"])("rejects %j with 400 before the lookup", async (id) => {
    const response = await get(id);

    expect(response.status).toBe(400);
    expect(mockGetAreaBoundary).not.toHaveBeenCalled();
  });

  it("looks up a valid Area id", async () => {
    mockGetAreaBoundary.mockResolvedValueOnce({ type: "FeatureCollection", features: [] });

    const response = await get("1");

    expect(response.status).toBe(200);
    expect(mockGetAreaBoundary).toHaveBeenCalledWith(1);
  });
});
