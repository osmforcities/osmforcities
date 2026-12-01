"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Map, { useControl } from "react-map-gl/maplibre";
import type { MapRef } from "react-map-gl/maplibre";
import type { IControl } from "maplibre-gl";
import "@/lib/maplibre-client";
import { Link } from "react-aria-components";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { mapStyle } from "@/lib/map-tiles";
import { getTemplateIcon } from "@/lib/category-icons";
import { computeInitialViewState } from "@/lib/utils";
import type { InitialViewState } from "@/lib/utils";
import type { ProcessedDatasetStats } from "@/lib/dataset-stats";
import { DatasetStatsRow } from "@/components/ui/dataset-stats-row";
import { TilesLayerGroup } from "@/components/dataset/map/layers/tiles-layer-group";
import { ensurePmtilesProtocol } from "@/lib/pmtiles-protocol";
import type { HeroTiles } from "@/lib/featured-hero";
import type { Bbox } from "@/types/geojson";
import { AoiBoundaryLayer } from "@/components/dataset/map/aoi-boundary-layer";
import { CompactLegend } from "@/components/dataset/map/compact-legend";
import { useMapLegend } from "@/components/dataset/map/use-map-legend";
import { useAreaBoundary } from "@/hooks/useAreaBoundary";

ensurePmtilesProtocol();

function applyViewState(map: MapRef | null, viewState: InitialViewState) {
  if (!map) return;
  if ("bounds" in viewState) {
    map.fitBounds(viewState.bounds, {
      ...viewState.fitBoundsOptions,
      duration: 0,
    });
  } else {
    map.jumpTo({
      center: [viewState.longitude, viewState.latitude],
      zoom: viewState.zoom,
    });
  }
}

class PortalControl implements IControl {
  readonly container = document.createElement("div");
  onAdd() {
    this.container.className = "maplibregl-ctrl";
    return this.container;
  }
  onRemove() {
    this.container.remove();
  }
}

// MapLibre stacks controls in a corner, so the card sits above the attribution at any height
function BottomRightControl({ children }: { children: ReactNode }) {
  const control = useControl(() => new PortalControl(), {
    position: "bottom-right",
  });
  return createPortal(children, control.container);
}

type FeaturedArea = {
  bounds: string | null;
  centerLat: number | null;
  centerLon: number | null;
};

type FeaturedDatasetMapClientProps = {
  datasetId: string;
  areaId: number;
  area: FeaturedArea;
  title: string;
  /** Category slug (icon fallback when the template has no icon) */
  category: string;
  /** Template slug for the template-specific icon */
  templateId: string;
  defaultView: string | null;
  filterableTags: string[];
  tiles: HeroTiles | null;
  stats: ProcessedDatasetStats;
  href: string;
};

export function FeaturedDatasetMapClient({
  datasetId,
  areaId,
  area,
  title,
  category,
  templateId,
  defaultView,
  filterableTags,
  tiles,
  stats,
  href,
}: FeaturedDatasetMapClientProps) {
  const t = useTranslations("Home.featuredDataset");
  const mapRef = useRef<MapRef | null>(null);
  const boundary = useAreaBoundary(areaId);

  const legend = useMapLegend({
    filterableTags,
    filterDimensions: tiles?.filterDimensions,
    defaultView,
    ageClockS: tiles?.ageClockS ?? null,
  });

  // Client-side navigation swaps props without remounting the Map, so
  // initialViewState alone would keep the old view. area is read via
  // ref because its identity changes every server render. The sync effect
  // must stay declared before the refit effect that reads it.
  const areaRef = useRef(area);
  useEffect(() => {
    areaRef.current = area;
  }, [area]);
  useEffect(() => {
    applyViewState(mapRef.current, computeInitialViewState(areaRef.current, null));
  }, [datasetId]);

  // The far-center guard and the no-bounds fallback both need the data bbox.
  // Refit only when it changes the outcome, so the common case never jumps.
  // Keyed by value: every server render sends a new bbox array
  const storedBboxKey = tiles?.bbox?.join(",");
  const dataBounds = useMemo(
    () => (storedBboxKey ? (storedBboxKey.split(",").map(Number) as Bbox) : null),
    [storedBboxKey]
  );
  useEffect(() => {
    if (!dataBounds) return;
    const withData = computeInitialViewState(areaRef.current, dataBounds);
    const withoutData = computeInitialViewState(areaRef.current, null);
    if (JSON.stringify(withData) !== JSON.stringify(withoutData)) {
      applyViewState(mapRef.current, withData);
    }
  }, [dataBounds]);

  const statItems = [
    { type: "features" as const, label: t("stats.features"), value: stats.features },
    { type: "contributors" as const, label: t("stats.contributors"), value: stats.contributors },
    { type: "lastEdited" as const, label: t("stats.lastEdited"), value: stats.lastEdited },
  ];

  return (
    <div className="relative h-full min-h-[320px] bg-gray-100 dark:bg-gray-900 [&_.maplibregl-map]:[font-family:inherit]!">
      <Map
        ref={mapRef}
        mapStyle={mapStyle}
        initialViewState={computeInitialViewState(area, null)}
        interactive={false}
        reuseMaps
        style={{ width: "100%", height: "100%" }}
      >
        {boundary && <AoiBoundaryLayer boundary={boundary} />}
        {tiles && (
          <TilesLayerGroup
            tilesUrl={tiles.url}
            profile={tiles.profile}
            paint={legend.paint}
            templateId={templateId}
          />
        )}
        <BottomRightControl>
          <Link
            href={href}
            aria-label={`${title} — ${t("viewDataset")}`}
            className="group block max-w-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-[0_4px_12px_rgba(0,0,0,0.1)] p-4 transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500"
          >
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center shrink-0 w-8 h-8 text-olive-600 opacity-60">
                {getTemplateIcon(templateId, category)}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {title}
                </h3>
                <DatasetStatsRow stats={statItems} className="mt-1.5" />
              </div>
              <ArrowRight
                aria-hidden
                strokeWidth={2.5}
                className="shrink-0 w-5 h-5 text-neutral-500 transition-all rtl:-scale-x-100 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 group-hover:text-olive-600"
              />
            </div>
          </Link>
        </BottomRightControl>
      </Map>

      {/* The info card is the accessible link, this one only widens the click target */}
      <a
        href={href}
        aria-hidden
        tabIndex={-1}
        className="group/map absolute inset-0 cursor-pointer"
      >
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 px-3 py-1.5 text-sm font-medium text-neutral-900 opacity-0 shadow transition-opacity group-hover/map:opacity-100 dark:bg-neutral-900/90 dark:text-neutral-100">
          {t("viewDataset")}
        </span>
      </a>

      {tiles && (
        // physical-direction: the map is not mirrored, so overlays keep its corners
        <div className="absolute right-3 top-3 sm:right-4 sm:top-4">
          <CompactLegend title={legend.title} rows={legend.rows} />
        </div>
      )}

    </div>
  );
}
