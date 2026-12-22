import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getClientInfo, trackEvent, type ClientInfo } from "../umami";

describe("getClientInfo", () => {
  it("extracts ip from x-forwarded-for (first entry)", () => {
    const headers = new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" });
    expect(getClientInfo(headers).ip).toBe("1.2.3.4");
  });

  it("falls back to x-real-ip when x-forwarded-for is absent", () => {
    const headers = new Headers({ "x-real-ip": "9.9.9.9" });
    expect(getClientInfo(headers).ip).toBe("9.9.9.9");
  });

  it("extracts userAgent", () => {
    const headers = new Headers({ "user-agent": "TestBrowser/1.0" });
    expect(getClientInfo(headers).userAgent).toBe("TestBrowser/1.0");
  });

  it("extracts first language tag from accept-language", () => {
    const headers = new Headers({ "accept-language": "pt-BR,pt;q=0.9,en;q=0.8" });
    expect(getClientInfo(headers).language).toBe("pt-BR");
  });

  it("returns undefined for absent headers", () => {
    const headers = new Headers({});
    const info = getClientInfo(headers);
    expect(info.ip).toBeUndefined();
    expect(info.userAgent).toBeUndefined();
    expect(info.language).toBeUndefined();
    expect(info.referrer).toBeUndefined();
  });
});

describe("trackEvent", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID = "test-website-id";
    process.env.NEXT_PUBLIC_UMAMI_URL = "https://analytics.example.com";
    vi.spyOn(global, "fetch").mockResolvedValue(new Response());
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("does nothing when env vars are absent", async () => {
    delete process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
    await trackEvent("test_event", "/test");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends POST to /api/send with event payload", async () => {
    await trackEvent("dataset_create", "/datasets/123/create");
    expect(fetch).toHaveBeenCalledOnce();

    const [url, opts] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://analytics.example.com/api/send");
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.payload.name).toBe("dataset_create");
    expect(body.payload.website).toBe("test-website-id");
  });

  it("sends the default site hostname when NEXT_PUBLIC_APP_URL is unset", async () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    await trackEvent("test_event", "/test");

    const [, opts] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.payload.hostname).toBe("osmforcities.org");
  });

  it("sends the hostname of the configured NEXT_PUBLIC_APP_URL", async () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://osmforcities.test";
    await trackEvent("test_event", "/test");

    const [, opts] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.payload.hostname).toBe("osmforcities.test");
  });

  it("forwards ip as x-umami-client-ip and userAgent as headers when clientInfo provided", async () => {
    const clientInfo: ClientInfo = { ip: "1.2.3.4", userAgent: "TestAgent/1" };
    await trackEvent("sign_up", "/sign-up", clientInfo);

    const [, opts] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((opts as RequestInit).headers).toMatchObject({
      "x-umami-client-ip": "1.2.3.4",
      "user-agent": "TestAgent/1",
    });
  });

  it("also sends ip and userAgent in the payload so Umami resolves full city", async () => {
    const clientInfo: ClientInfo = { ip: "1.2.3.4", userAgent: "TestAgent/1" };
    await trackEvent("sign_up", "/sign-up", clientInfo);

    const [, opts] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.payload.ip).toBe("1.2.3.4");
    expect(body.payload.userAgent).toBe("TestAgent/1");
  });

  it("omits ip/userAgent from payload when clientInfo is absent", async () => {
    await trackEvent("test_event", "/test");

    const [, opts] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse((opts as RequestInit).body as string);
    expect(body.payload.ip).toBeUndefined();
    expect(body.payload.userAgent).toBeUndefined();
  });

  it("never rejects when fetch fails (tracking must not break user flows)", async () => {
    vi.spyOn(global, "fetch").mockRejectedValue(new Error("network down"));
    await expect(trackEvent("dataset_save", "/datasets/1/save")).resolves.toBeUndefined();
  });
});
