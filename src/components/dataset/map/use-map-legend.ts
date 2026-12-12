import { useCallback, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { buildLegendRows, type LegendCategory } from "@/lib/curated-themes";
import type { AgeCategory } from "@/lib/feature-age";
import type { FilterDimension } from "@/lib/filter-dimensions";
import {
  AGE_VIEW_ID,
  legendViews,
  mapPaint,
  openLegend,
  openingViewId,
  settleLegend,
  selectLegendView,
  toggleLegendRow,
} from "@/lib/map-legend";
import { tagLabel, tagValue, type MessageResolver } from "@/lib/tag-i18n";
import type { LegendViewOption } from "./interactive-legend";
import { ageLegendRow } from "./layers/map-style";

type MapLegendSource = {
  filterableTags: readonly string[];
  filterDimensions: FilterDimension[] | undefined;
  defaultView: string | null | undefined;
  ageClockS: number | null;
};

export function useMapLegend({
  filterableTags,
  filterDimensions,
  defaultView,
  ageClockS,
}: MapLegendSource) {
  const t = useTranslations("DatasetMap");
  // Tag keys and values are OSM data, not message-key literals
  const tTagLabel = useTranslations("TagLabel") as unknown as MessageResolver;
  const tTagValue = useTranslations("TagValue") as unknown as MessageResolver;
  const locale = useLocale();

  const { themes, ageValues } = useMemo(
    () => legendViews(filterableTags, filterDimensions),
    [filterableTags, filterDimensions]
  );
  const openingId = openingViewId(themes, defaultView);

  const [storedState, setState] = useState(() => openLegend(openingId));
  const state = settleLegend(storedState, themes, openingId);
  if (state !== storedState) setState(state);
  const theme = themes.find(({ field }) => field === state.viewId) ?? null;

  const views: LegendViewOption[] = useMemo(
    () => [
      { id: AGE_VIEW_ID, label: t("lastEditedLegend") },
      ...themes.map(({ field }) => ({ id: field, label: tagLabel(tTagLabel, field) })),
    ],
    [themes, t, tTagLabel]
  );
  const viewId = theme?.field ?? AGE_VIEW_ID;

  const rows: LegendCategory[] = useMemo(() => {
    if (!theme) {
      return ageValues.map(({ value, count }) => ({
        ...ageLegendRow(value as AgeCategory, t),
        count,
      }));
    }
    return buildLegendRows(theme, {
      localizeValue: (value) => tagValue(tTagValue, theme.field, value),
      locale,
      otherLabel: t("legendOther"),
      missingLabel: t("legendMissing"),
    });
  }, [theme, ageValues, t, tTagValue, locale]);

  const [highlightedId, highlightRow] = useState<string | null>(null);
  const paint = useMemo(
    () => mapPaint(theme, ageClockS, state.hiddenIds, highlightedId),
    [theme, ageClockS, state.hiddenIds, highlightedId]
  );

  const selectView = useCallback(
    (nextViewId: string) => setState((prev) => selectLegendView(prev, nextViewId)),
    []
  );
  const toggleRow = useCallback(
    (rowId: string) => setState((prev) => toggleLegendRow(prev, rowId)),
    []
  );

  return {
    views,
    viewId,
    title: views.find(({ id }) => id === viewId)?.label ?? "",
    rows,
    hiddenIds: state.hiddenIds,
    selectView,
    toggleRow,
    highlightRow,
    paint,
  };
}
