import { describe, it, expect, vi, afterEach } from "vitest";
import { getAreaDetailsById, nominatimApiUrl } from "@/lib/nominatim";

const nominatimLog = vi.hoisted(() => ({ info: vi.fn() }));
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

  it("writes one log line of kind lookup per request", async () => {
    vi.stubEnv("NOMINATIM_API_URL", "http://localhost:3000/api/mock-nominatim");
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response("[]")));

    await getAreaDetailsById(271110);

    expect(nominatimLog.info).toHaveBeenCalledExactlyOnceWith("Nominatim request", {
      kind: "lookup",
    });
  });
});
