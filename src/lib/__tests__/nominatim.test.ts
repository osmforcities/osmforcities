import { describe, it, expect, vi, afterEach } from "vitest";
import { getAreaDetailsById, lookupAreas, nominatimApiUrl } from "@/lib/nominatim";
import parisRaw from "./fixtures/nominatim-search-paris.json";

vi.hoisted(() => {
  process.env.NOMINATIM_API_URL = "http://localhost:3000/api/mock-nominatim";
  process.env.NOMINATIM_SEARCH_INTERVAL_MS = "0";
});
const nominatimLog = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/logger", () => ({ createLogger: () => nominatimLog }));

afterEach(() => {
  nominatimLog.info.mockClear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("nominatimApiUrl", () => {
  it("refuses a non-local Nominatim in test mode", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("NOMINATIM_API_URL", "https://nominatim.example.org");
    expect(() => nominatimApiUrl()).toThrow(/not allowed in test mode/);
  });

  it("allows a local Nominatim in test mode", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("NOMINATIM_API_URL", "http://localhost:3000/api/mock-nominatim");
    expect(nominatimApiUrl()).toBe("http://localhost:3000/api/mock-nominatim");
  });

  it("defaults to the public Nominatim outside test mode", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NOMINATIM_API_URL", "");
    expect(nominatimApiUrl()).toBe("https://nominatim.openstreetmap.org");
  });
});

describe("getAreaDetailsById", () => {
  it("looks the relation up on NOMINATIM_API_URL", async () => {
    vi.stubEnv("NOMINATIM_API_URL", "http://localhost:3000/api/mock-nominatim");
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);

    await getAreaDetailsById(271110);

    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe(
      "http://localhost:3000/api/mock-nominatim/lookup"
    );
    expect(url.searchParams.get("osm_ids")).toBe("R271110");
  });

  it("asks for Simplified Chinese names, not the mixed name:zh, for zh-CN", async () => {
    vi.stubEnv("NOMINATIM_API_URL", "http://localhost:3000/api/mock-nominatim");
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);

    await getAreaDetailsById(271110, "zh-CN");

    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.get("accept-language")).toBe("zh-Hans,zh");
  });

  it("asks for fresh answers, not a cached copy", async () => {
    vi.stubEnv("NOMINATIM_API_URL", "http://localhost:3000/api/mock-nominatim");
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);

    await getAreaDetailsById(271110);

    expect(fetchMock.mock.calls[0][1]).toMatchObject({ cache: "no-store" });
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("writes one log line of kind lookup per request", async () => {
    vi.stubEnv("NOMINATIM_API_URL", "http://localhost:3000/api/mock-nominatim");
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response("[]")));

    await getAreaDetailsById(271110);

    expect(nominatimLog.info).toHaveBeenCalledExactlyOnceWith("Nominatim request", {
      kind: "lookup",
    });
  });

  it("returns null when Nominatim does not know the relation", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response("[]")));

    expect(await getAreaDetailsById(999999999)).toBeNull();
  });

  it("throws when the lookup fails", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response("", { status: 503 })));

    await expect(getAreaDetailsById(271110)).rejects.toThrow("Nominatim lookup failed: 271110");
  });
});

describe("lookupAreas", () => {
  it("looks every relation up in one request and converts each result", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(parisRaw))
    );
    vi.stubGlobal("fetch", fetchMock);

    const areas = await lookupAreas([7444, 71525], "pt-BR");

    expect(fetchMock).toHaveBeenCalledOnce();
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.get("osm_ids")).toBe("R7444,R71525");
    expect(url.searchParams.get("accept-language")).toBe("pt-BR,pt");
    expect(areas?.map((area) => area.id)).toEqual([7444, 71525]);
  });

  it("drops a malformed result and keeps the others", async () => {
    const [suburb, city] = parisRaw;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        new Response(JSON.stringify([{ ...suburb, lat: undefined }, city]))
      )
    );

    const areas = await lookupAreas([7444, 71525], "en");

    expect(areas?.map((area) => area.id)).toEqual([71525]);
  });

  it("returns null when Nominatim answers an error", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response("", { status: 503 })));

    expect(await lookupAreas([271110], "en")).toBeNull();
  });

  it("returns null when the request throws", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")));

    expect(await lookupAreas([271110], "en")).toBeNull();
  });
});
