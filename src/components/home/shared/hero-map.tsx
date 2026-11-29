"use client";

import { useMemo } from "react";
import Map from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { HERO_LOCATIONS } from "./hero-map-locations";
import { mapStyle } from "@/lib/map-tiles";
import { MapZoomControl } from "@/components/ui/map-zoom-control";
import { ensureRtlTextPlugin } from "@/lib/maplibre-rtl-text";

ensureRtlTextPlugin();

export function HeroMap() {

  const location = useMemo(() => {
    const fallback = HERO_LOCATIONS[0];
    if (!fallback) return null;
    const randomIndex = Math.floor(Math.random() * HERO_LOCATIONS.length);
    return HERO_LOCATIONS[randomIndex] ?? fallback;
  }, []);

  return (
    <div className="relative h-full min-h-[320px] bg-gray-100 dark:bg-gray-900">
      <Map
        mapStyle={mapStyle}
        initialViewState={
          location ?? {
            longitude: 0,
            latitude: 0,
            zoom: 1,
          }
        }
        dragPan
        scrollZoom={false}
        dragRotate={false}
        doubleClickZoom
        touchZoomRotate
        keyboard
        reuseMaps
        key={location?.id ?? "hero-map"}
        style={{ width: "100%", height: "100%" }}
      >
        <MapZoomControl />
      </Map>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/25 via-transparent to-transparent" />
    </div>
  );
}
