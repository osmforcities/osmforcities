import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import parisRaw from "./fixtures/nominatim-search-paris.json";
import saoPauloRaw from "./fixtures/nominatim-search-sao-paulo.json";
import osascoRaw from "./fixtures/nominatim-search-osasco.json";
import mexicoRaw from "./fixtures/nominatim-search-mexico.json";
import { DAY_MS } from "@/lib/time";
import { fromNominatim } from "@/lib/area-conversion";
import { NominatimSearchResponseSchema } from "@/schemas/nominatim";

const nominatimLog = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));
const storeAreaLookups = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", () => ({ createLogger: () => nominatimLog }));
vi.mock("@/lib/area-details", () => ({ storeAreaLookups }));

type SearchModule = typeof import("@/lib/nominatim-search");
let searchAreas: SearchModule["searchAreas"];
let NominatimBusyError: typeof import("@/lib/nominatim")["NominatimBusyError"];

function stubFetch(body: unknown) {
  const fetchMock = vi
    .fn()
    .mockImplementation(
      async () => new Response(JSON.stringify(body), { status: 200 })
    );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const ids = (results: { id: number }[] | null) => results?.map((r) => r.id);

describe("searchAreas", () => {
  beforeEach(async () => {
    // The helper refuses external calls under NODE_ENV=test; fetch is stubbed.
    vi.stubEnv("NODE_ENV", "development");
    // Fresh module per test so the slot schedule and cache start empty.
    vi.resetModules();
    ({ searchAreas } = await import("@/lib/nominatim-search"));
    ({ NominatimBusyError } = await import("@/lib/nominatim"));
    nominatimLog.info.mockClear();
    nominatimLog.warn.mockClear();
    nominatimLog.error.mockClear();
    storeAreaLookups.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("requests extratags, name translations and the locale, with a User-Agent", async () => {
    const fetchMock = stubFetch([]);
    await searchAreas("  Paris  ", "pt-BR");

    const [requestUrl, init] = fetchMock.mock.calls[0];
    const url = new URL(requestUrl);
    expect(url.searchParams.get("q")).toBe("Paris");
    expect(url.searchParams.get("extratags")).toBe("1");
    expect(url.searchParams.get("namedetails")).toBe("1");
    expect(url.searchParams.get("addressdetails")).toBe("1");
    expect(url.searchParams.get("accept-language")).toBe("pt-BR,pt");
    expect(url.searchParams.has("polygon_geojson")).toBe(false);
    expect(init.headers["User-Agent"]).toMatch(/\S/);
  });

  it("collapses boundaries that are the same place", async () => {
    stubFetch(parisRaw);
    expect(ids(await searchAreas("Paris", "en"))).toEqual([7444]);

    stubFetch(osascoRaw);
    vi.useFakeTimers();
    const pending = searchAreas("Osasco", "en");
    await vi.advanceTimersByTimeAsync(1000);
    expect(ids(await pending)).toEqual([43713, 298470]);
  });

  it("ranks cities before countries", async () => {
    stubFetch(mexicoRaw);
    expect(ids(await searchAreas("mexico", "en"))).toEqual([17483459, 114686]);
  });

  it("drops non-relation results", async () => {
    stubFetch(saoPauloRaw);
    expect(ids(await searchAreas("São Paulo", "en"))).toEqual([298285, 298204]);
  });

  it("does not call Nominatim for fewer than 3 characters", async () => {
    const fetchMock = stubFetch([]);
    expect(await searchAreas(" Pa ", "en")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("searches a two-character Chinese name", async () => {
    const fetchMock = stubFetch([]);
    await searchAreas("上海", "zh-CN");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not call Nominatim for a single Chinese character", async () => {
    const fetchMock = stubFetch([]);
    expect(await searchAreas("上", "zh-CN")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe("stored Areas", () => {
    const parisWithNames = parisRaw.map((result) => ({
      ...result,
      namedetails: { name: result.name, "name:pt": "Paris", "name:ja": "パリ" },
    }));

    it("stores the Areas of a result for the search locale, as a lookup returns them", async () => {
      stubFetch(parisWithNames);

      await searchAreas("Paris", "pt-BR");

      const commune = NominatimSearchResponseSchema.parse(parisWithNames).find(
        (result) => result.osm_id === 7444
      )!;
      expect(storeAreaLookups).toHaveBeenCalledExactlyOnceWith(
        [fromNominatim(commune)],
        "pt-BR"
      );
      expect(storeAreaLookups.mock.calls[0][0][0]).toMatchObject({
        names: { default: "Paris", pt: "Paris", ja: "パリ" },
        addresstype: "suburb",
      });
    });

    it("keeps name translations out of the search results", async () => {
      stubFetch(parisWithNames);

      const [paris] = (await searchAreas("Paris", "en"))!;

      expect(paris.names).toEqual({});
      expect(paris.name).toBe("Paris");
    });

    it("writes nothing for an answer served from the search cache", async () => {
      stubFetch(parisRaw);

      await searchAreas("Paris", "en");
      await searchAreas("Paris", "en");
      await searchAreas("Paris", "en", { cacheOnly: true });

      expect(storeAreaLookups).toHaveBeenCalledTimes(1);
    });
  });

  describe("log", () => {
    it("writes one line of kind search per request, and none for a cached answer", async () => {
      stubFetch(parisRaw);

      await searchAreas("Paris", "en");
      await searchAreas("Paris", "en");

      expect(nominatimLog.info).toHaveBeenCalledExactlyOnceWith("Nominatim request", {
        kind: "search",
      });
    });
  });

  describe("cache", () => {
    it("serves a repeated term in the same language without a request", async () => {
      const fetchMock = stubFetch(parisRaw);
      await searchAreas("Paris", "en");
      expect(ids(await searchAreas(" paris ", "en"))).toEqual([7444]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("keeps languages apart", async () => {
      vi.useFakeTimers();
      const fetchMock = stubFetch(parisRaw);
      await searchAreas("Paris", "en");
      const pending = searchAreas("Paris", "fr");
      await vi.advanceTimersByTimeAsync(1000);
      await pending;
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("returns null on a miss with cacheOnly, without a request", async () => {
      const fetchMock = stubFetch(parisRaw);
      expect(await searchAreas("Paris", "en", { cacheOnly: true })).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();

      await searchAreas("Paris", "en");
      expect(ids(await searchAreas("Paris", "en", { cacheOnly: true }))).toEqual([7444]);
    });

    it("caches an empty result", async () => {
      const fetchMock = stubFetch([]);
      await searchAreas("Nowhere", "en");
      expect(await searchAreas("Nowhere", "en", { cacheOnly: true })).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("expires after a day", async () => {
      vi.useFakeTimers();
      const fetchMock = stubFetch(parisRaw);
      await searchAreas("Paris", "en");
      vi.advanceTimersByTime(DAY_MS);
      expect(await searchAreas("Paris", "en", { cacheOnly: true })).toBeNull();
      await searchAreas("Paris", "en");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("does not cache a failed request", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response("", { status: 503 }))
      );
      await expect(searchAreas("Paris", "en")).rejects.toThrow(/503/);
      expect(await searchAreas("Paris", "en", { cacheOnly: true })).toBeNull();
    });
  });

  describe("rate", () => {
    it("spaces requests one second apart by default", async () => {
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const searches = [
        searchAreas("Par", "en"),
        searchAreas("Pari", "en"),
        searchAreas("Paris", "en"),
      ];

      await vi.advanceTimersByTimeAsync(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1000);
      expect(fetchMock).toHaveBeenCalledTimes(3);

      await Promise.all(searches);
    });

    it("spaces a lookup one second after a search", async () => {
      const { lookupAreas } = await import("@/lib/nominatim");
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const requests = [searchAreas("Paris", "en"), lookupAreas([71525], "en")];

      await vi.advanceTimersByTimeAsync(999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(new URL(fetchMock.mock.calls[1][0]).pathname).toMatch(/\/lookup$/);

      await Promise.all(requests);
    });

    it("lets a lookup wait behind a full search queue instead of refusing it", async () => {
      const { lookupAreas } = await import("@/lib/nominatim");
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const searches = ["aaa", "bbb", "ccc", "ddd", "eee", "fff"].map((term) =>
        searchAreas(term, "en")
      );
      const lookup = lookupAreas([71525], "en");

      await vi.advanceTimersByTimeAsync(6000);
      await Promise.all(searches);
      expect(await lookup).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(7);
    });

    it("gives up a lookup with a wait limit behind a full search queue", async () => {
      const { lookupAreas } = await import("@/lib/nominatim");
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const searches = ["aaa", "bbb", "ccc", "ddd", "eee", "fff"].map((term) =>
        searchAreas(term, "en")
      );

      expect(await lookupAreas([71525], "en", { maxWaitMs: 5000 })).toBeNull();
      expect(nominatimLog.warn).toHaveBeenCalledOnce();
      expect(nominatimLog.error).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(5000);
      await Promise.all(searches);
      expect(fetchMock).toHaveBeenCalledTimes(6);
    });

    it("takes the interval from NOMINATIM_SEARCH_INTERVAL_MS for a custom instance", async () => {
      vi.stubEnv("NOMINATIM_API_URL", "https://nominatim.example.org");
      vi.stubEnv("NOMINATIM_SEARCH_INTERVAL_MS", "500");
      vi.resetModules();
      ({ searchAreas } = await import("@/lib/nominatim-search"));
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const searches = [searchAreas("Par", "en"), searchAreas("Pari", "en")];
      await vi.advanceTimersByTimeAsync(500);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await Promise.all(searches);
    });

    it("allows no interval for a custom instance set to 0", async () => {
      vi.stubEnv("NOMINATIM_API_URL", "https://nominatim.example.org");
      vi.stubEnv("NOMINATIM_SEARCH_INTERVAL_MS", "0");
      vi.resetModules();
      ({ searchAreas } = await import("@/lib/nominatim-search"));
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const searches = [searchAreas("Par", "en"), searchAreas("Pari", "en")];
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await Promise.all(searches);
    });

    it("keeps one second between requests to the public instance", async () => {
      vi.stubEnv("NOMINATIM_API_URL", "");
      vi.stubEnv("NOMINATIM_SEARCH_INTERVAL_MS", "200");
      vi.resetModules();
      ({ searchAreas } = await import("@/lib/nominatim-search"));
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const searches = [searchAreas("Par", "en"), searchAreas("Pari", "en")];
      await vi.advanceTimersByTimeAsync(999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await Promise.all(searches);
    });

    it("keeps one second when the public instance is set explicitly", async () => {
      vi.stubEnv("NOMINATIM_API_URL", "https://nominatim.openstreetmap.org/");
      vi.stubEnv("NOMINATIM_SEARCH_INTERVAL_MS", "0");
      vi.resetModules();
      ({ searchAreas } = await import("@/lib/nominatim-search"));
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const searches = [searchAreas("Par", "en"), searchAreas("Pari", "en")];
      await vi.advanceTimersByTimeAsync(999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await Promise.all(searches);
    });

    it("falls back to one second when the interval is not a number", async () => {
      vi.stubEnv("NOMINATIM_API_URL", "https://nominatim.example.org");
      vi.stubEnv("NOMINATIM_SEARCH_INTERVAL_MS", "1s");
      vi.resetModules();
      ({ searchAreas } = await import("@/lib/nominatim-search"));
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const searches = [searchAreas("Par", "en"), searchAreas("Pari", "en")];
      await vi.advanceTimersByTimeAsync(999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await Promise.all(searches);
    });

    it("refuses a search that would queue longer than five seconds", async () => {
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);

      const queued = ["aaa", "bbb", "ccc", "ddd", "eee", "fff"].map((term) =>
        searchAreas(term, "en")
      );
      const refused = searchAreas("ggg", "en").catch((error: unknown) => error);

      expect(await refused).toBeInstanceOf(NominatimBusyError);
      expect(await refused).toHaveProperty("retryAfterMs", 6000);
      await vi.advanceTimersByTimeAsync(5000);
      await Promise.all(queued);
      expect(fetchMock).toHaveBeenCalledTimes(6);
    });

    it("skips a queued search whose request was aborted", async () => {
      vi.useFakeTimers();
      const fetchMock = stubFetch([]);
      const controller = new AbortController();

      const first = searchAreas("Par", "en");
      const stale = searchAreas("Pari", "en", {
        signal: controller.signal,
      }).catch((error: unknown) => error);
      controller.abort();

      await vi.advanceTimersByTimeAsync(1000);
      await first;
      expect(await stale).toHaveProperty("name", "AbortError");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});
