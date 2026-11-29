import maplibregl from "maplibre-gl";

const PLUGIN_URL = "/vendor/mapbox-gl-rtl-text-0.3.0/mapbox-gl-rtl-text.js";

export function ensureRtlTextPlugin(): void {
  if (typeof window === "undefined") return;
  if (maplibregl.getRTLTextPluginStatus() !== "unavailable") return;
  void maplibregl.setRTLTextPlugin(PLUGIN_URL, true);
}
