import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const maplibre = vi.hoisted(() => ({
  getRTLTextPluginStatus: vi.fn(),
  setRTLTextPlugin: vi.fn(() => Promise.resolve()),
}));
vi.mock("maplibre-gl", () => ({ default: maplibre }));

import { ensureRtlTextPlugin } from "../maplibre-rtl-text";

describe("ensureRtlTextPlugin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("window", {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it("registers the same-site plugin lazily when none is set", () => {
    maplibre.getRTLTextPluginStatus.mockReturnValue("unavailable");
    ensureRtlTextPlugin();
    expect(maplibre.setRTLTextPlugin).toHaveBeenCalledWith(
      "/vendor/mapbox-gl-rtl-text-0.3.0/mapbox-gl-rtl-text.js",
      true
    );
  });

  it("leaves an already registered plugin alone", () => {
    maplibre.getRTLTextPluginStatus.mockReturnValue("deferred");
    ensureRtlTextPlugin();
    expect(maplibre.setRTLTextPlugin).not.toHaveBeenCalled();
  });
});
