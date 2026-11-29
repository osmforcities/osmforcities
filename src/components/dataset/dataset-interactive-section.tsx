"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import type { Feature, FeatureCollection } from "geojson";
import type { Dataset } from "@/schemas/dataset";
import { Link } from "@/i18n/navigation";
import { DatasetMapWrapper, type DatasetFullMapHandle } from "@/components/dataset/map-wrapper";
import { CategoryFacet } from "@/components/dataset/category-facet";
import { DatasetInfoPanel } from "@/components/dataset/dataset-info-panel";
import { DatasetPanelStats } from "@/components/dataset/dataset-panel-stats";
import { DatasetTimestamps } from "@/components/dataset/dataset-timestamps";
import { OverpassQueryChip } from "@/components/dataset/overpass-query-chip";
import { DatasetActionsSection } from "@/components/dataset/dataset-actions-section";
import { FeatureDetailPanel } from "@/components/dataset/feature-detail-panel";
import type { FeatureSelectHandler } from "@/components/dataset/map/hooks";
import type { TagSet } from "@/lib/tiles-full-tags";

type DatasetInteractiveSectionProps = {
  dataset: Dataset;
  boundary: FeatureCollection | null;
  // Resolved server-side (prefers fresh Nominatim areaInfo) so the back link
  // stays consistent with the rest of the page even when the stored
  // dataset.area.names map lacks the current locale.
  areaName: string;
  categoryHref: string;
  query: string;
  savedCount?: number;
  saveLimit?: number;
};

export function DatasetInteractiveSection({
  dataset,
  boundary,
  areaName,
  categoryHref,
  query,
  savedCount = 0,
  saveLimit,
}: DatasetInteractiveSectionProps) {
  const [selection, setSelection] = useState<{
    feature: Feature;
    tagSet: TagSet;
  } | null>(null);
  const selectFeature: FeatureSelectHandler = useCallback(
    (feature, tagSet = "full") => setSelection(feature && { feature, tagSet }),
    []
  );
  const [lastChecked, setLastChecked] = useState(dataset.lastChecked);
  const mapRef = useRef<DatasetFullMapHandle>(null);
  const t = useTranslations("DatasetPage");

  useEffect(() => {
    // Expose test hook in test mode or development
    if (process.env.NODE_ENV === "test" || process.env.NODE_ENV === "development") {
      (window as unknown as Record<string, unknown>).__triggerFeatureSelect =
        selectFeature;
      return () => {
        delete (window as unknown as Record<string, unknown>).__triggerFeatureSelect;
      };
    }
  }, [selectFeature]);

  return (
    <div className="flex flex-col lg:flex-row lg:flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Side Panel */}
      <aside className="bg-white border-b lg:border-b-0 lg:border-e border-gray-200 px-6 py-4 flex flex-col lg:w-96 lg:flex-shrink-0 lg:h-full">
        {selection ? (
          <FeatureDetailPanel
            feature={selection.feature}
            tagSet={selection.tagSet}
            onBack={() => {
              setSelection(null);
              mapRef.current?.deselectFeature();
            }}
          />
        ) : (
          <div
            className="flex flex-col flex-1 min-h-0"
            data-testid="dataset-sidebar-default"
          >
            {/* Section 1 — title area: back link, dataset info, and freshness
                timestamps (surfaced up top as decision-relevant provenance).
                Fixed at top, never scrolls. */}
            <div className="shrink-0">
              {/* Back to the category the dataset was picked from. */}
              <div className="mb-2 flex">
                <Link
                  href={categoryHref}
                  className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 hover:underline transition-colors"
                >
                  <ArrowLeft className="size-3.5 flex-shrink-0 rtl:-scale-x-100" aria-hidden />
                  {t("back")}
                </Link>
              </div>
              <DatasetInfoPanel dataset={dataset} areaName={areaName} />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <CategoryFacet category={dataset.template.category} areaName={areaName} categoryHref={categoryHref} />
                <DatasetTimestamps dataset={dataset} lastChecked={lastChecked} />
                <OverpassQueryChip query={query} />
              </div>
            </div>

            {/* Section 2 — tiered stats: the only scrollable region. A tinted
                well framed by top and bottom rules; the white stat cards inside
                read as cards against it. Breaks out of the aside's px-6 gutters
                (-mx-6) so the well spans full width and its scrollbar sits flush
                to the container's right edge; the inner px-6 keeps card content
                aligned with the header above. Focusable + labelled so keyboard-
                only users can reach and scroll it (WCAG 2.1.1). */}
            <div
              role="region"
              aria-label={t("statsRegion")}
              tabIndex={0}
              className="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable_both-edges] flex flex-col border-y border-gray-200 my-3 -mx-6 bg-gray-50 px-6 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-olive-500"
            >
              <DatasetPanelStats dataset={dataset} />
            </div>

            {/* Section 3 — action buttons: fixed height at the bottom. */}
            <DatasetActionsSection
              dataset={dataset}
              savedCount={savedCount}
              saveLimit={saveLimit}
              onRefreshed={setLastChecked}
            />
          </div>
        )}
      </aside>

      {/* Map Panel */}
      <div className="lg:flex-1 lg:h-full h-[60vh]">
        <DatasetMapWrapper
          ref={mapRef}
          dataset={dataset}
          boundary={boundary}
          onFeatureSelect={selectFeature}
        />
      </div>
    </div>
  );
}
