"use client";

import { useFormatter, useTranslations } from "next-intl";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { Feature } from "geojson";
import { AGE_TS_KEY, featureTs } from "@/lib/feature-age";
import type { TagSet } from "@/lib/tiles-full-tags";
import { SECOND_MS } from "@/lib/time";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { sendBrowserEvent } from "@/components/analytics/track-view";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableHeader,
  Row,
  Cell,
  Column,
} from "react-aria-components";

const KEY_CELL_CLASSES =
  "py-1.5 pe-3 text-sm font-medium text-gray-500 align-top whitespace-nowrap";
const VALUE_CELL_CLASSES = "py-1.5 text-sm text-gray-800 break-all";
const ROW_CLASSES = "border-b border-gray-200 last:border-b-0";
const SKELETON_ROWS = ["a", "b", "c", "d", "e"];

type FeatureDetailPanelProps = {
  areaId: number;
  templateId: string;
  feature: Feature;
  tagSet: TagSet;
  onBack: () => void;
};

const HIDDEN_KEYS = new Set(["id", AGE_TS_KEY]);

export function FeatureDetailPanel({
  areaId,
  templateId,
  feature,
  tagSet,
  onBack,
}: FeatureDetailPanelProps) {
  const t = useTranslations("DatasetMap");
  const format = useFormatter();
  const properties = feature.properties || {};
  const loading = tagSet === "loading";

  // Tile hits carry "id" as "node/12345" (copied from "@id" on selection)
  const osmFeatureId = properties["id"];
  const [osmType, osmId] =
    typeof osmFeatureId === "string" && osmFeatureId.includes("/")
      ? osmFeatureId.split("/")
      : [undefined, undefined];

  // Bare member nodes carry _ts 0
  const editedTs = featureTs(feature);

  let name: string | undefined;
  const displayTags: [string, string][] = [];

  Object.entries(properties)
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([key, value]) => {
      if (key.startsWith("@") || HIDDEN_KEYS.has(key)) return;
      if (key === "name") { name = String(value); return; }
      displayTags.push([key, String(value)]);
    });

  const osmUrl =
    osmType && osmId
      ? `https://www.openstreetmap.org/${osmType}/${osmId}`
      : null;

  const formattedDate = editedTs
    ? format.dateTime(new Date(editedTs * SECOND_MS), { dateStyle: "medium" })
    : null;

  return (
    <div className="flex flex-col h-full" data-testid="feature-detail-panel">
      <button
        onClick={onBack}
        className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 mb-4 -ms-1 self-start"
      >
        <ArrowLeft className="size-4 rtl:-scale-x-100" />
        {t("back")}
      </button>

      <div className="flex-1 overflow-y-auto space-y-4">
        <div>
          {name ? (
            <h2 className="text-base font-semibold text-gray-900">{name}</h2>
          ) : (
            <h2 className="text-base font-semibold text-gray-900">
              {osmType && osmId
                ? `${osmType.charAt(0).toUpperCase() + osmType.slice(1)} ${osmId}`
                : t("noAdditionalInfo")}
            </h2>
          )}
        </div>

        {(displayTags.length > 0 || loading) && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-gray-900">{t("tags")}</h3>
            <Table aria-label={t("tags")} className="w-full">
              <TableHeader>
                <Column isRowHeader className="w-1/2 text-start py-2 text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {t("key")}
                </Column>
                <Column className="w-1/2 text-start py-2 text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {t("value")}
                </Column>
              </TableHeader>
              <TableBody>
                {loading
                  ? SKELETON_ROWS.map((row) => (
                      <Row key={row} className={ROW_CLASSES}>
                        <Cell className={KEY_CELL_CLASSES}>
                          <span className="block h-5 w-3/4 animate-pulse rounded bg-gray-200" />
                        </Cell>
                        <Cell className={VALUE_CELL_CLASSES}>
                          <span className="block h-5 w-2/3 animate-pulse rounded bg-gray-200" />
                        </Cell>
                      </Row>
                    ))
                  : displayTags.map(([key, value]) => (
                      <Row key={key} className={ROW_CLASSES}>
                        <Cell className={KEY_CELL_CLASSES}><bdi>{key}</bdi></Cell>
                        <Cell className={VALUE_CELL_CLASSES}><bdi>{value}</bdi></Cell>
                      </Row>
                    ))}
              </TableBody>
            </Table>
          </div>
        )}
        <span role="status" className="sr-only">
          {loading ? t("loadingFullTags") : ""}
        </span>
        {tagSet === "drawn" && (
          <p className="text-sm text-gray-500">{t("zoomInForFullTags")}</p>
        )}

        {formattedDate && (
          <p className="text-xs text-gray-500">
            {t("lastEditedOn", { date: formattedDate })}
          </p>
        )}
      </div>

      {osmUrl && (
        <Button
          asChild
          variant="outline"
          className="w-full h-10"
        >
          <a
            href={osmUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              sendBrowserEvent(ANALYTICS_EVENTS.FEATURE_OSM_OPEN, {
                areaId: String(areaId),
                templateId,
              })
            }
          >
            {t("openInOsm")}
            <ExternalLink className="h-4 w-4" />
          </a>
        </Button>
      )}
    </div>
  );
}
