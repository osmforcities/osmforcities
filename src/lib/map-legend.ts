import type { FilterSpecification } from "maplibre-gl";
import {
  buildAgeVisibilityFilter,
  buildCuratedThemesFromDimensions,
  buildTagVisibilityFilter,
  findOpeningTheme,
  MISSING_CATEGORY,
  OTHER_CATEGORY,
  type CuratedTheme,
} from "./curated-themes";
import { AGE_CATEGORY_ORDER } from "./feature-age";
import { resolveFilterDimensions, type FilterDimension } from "./filter-dimensions";

export const AGE_VIEW_ID = "age";

export type PaintSource = {
  theme: CuratedTheme | null;
  ageClockS: number | null;
};

export type MapPaint = PaintSource & {
  visibilityFilter?: FilterSpecification;
  highlightFilter?: FilterSpecification;
};

export function legendViews(
  filterableTags: readonly string[],
  storedDimensions: FilterDimension[] | undefined
) {
  const dimensions = resolveFilterDimensions(filterableTags, storedDimensions);
  return {
    themes: buildCuratedThemesFromDimensions(dimensions),
    ageValues: dimensions.find((d) => d.kind === "age")?.values ?? [],
  };
}

export function openingViewId(
  themes: CuratedTheme[],
  defaultView: string | null | undefined
): string {
  return findOpeningTheme(themes, defaultView)?.field ?? AGE_VIEW_ID;
}

const NOTHING_HIDDEN: ReadonlySet<string> = new Set();

export type LegendState = {
  openingId: string;
  viewId: string;
  hiddenIds: ReadonlySet<string>;
};

export function openLegend(openingId: string): LegendState {
  return { openingId, viewId: openingId, hiddenIds: NOTHING_HIDDEN };
}

/** Same object back when nothing changed, so the hook's render-time setState settles */
export function settleLegend(
  state: LegendState,
  themes: CuratedTheme[],
  openingId: string
): LegendState {
  if (state.openingId !== openingId) return openLegend(openingId);
  const viewVanished =
    state.viewId !== AGE_VIEW_ID && !themes.some(({ field }) => field === state.viewId);
  return viewVanished ? { openingId, viewId: AGE_VIEW_ID, hiddenIds: NOTHING_HIDDEN } : state;
}

export function selectLegendView(state: LegendState, viewId: string): LegendState {
  return { ...state, viewId, hiddenIds: NOTHING_HIDDEN };
}

export function toggleLegendRow(state: LegendState, rowId: string): LegendState {
  const hiddenIds = new Set(state.hiddenIds);
  if (hiddenIds.has(rowId)) hiddenIds.delete(rowId);
  else hiddenIds.add(rowId);
  return { ...state, hiddenIds };
}

function rowIds(theme: CuratedTheme | null): string[] {
  return theme
    ? [
        ...theme.topValues.map(({ value }) => value.toLowerCase()),
        OTHER_CATEGORY,
        MISSING_CATEGORY,
      ]
    : [...AGE_CATEGORY_ORDER];
}

function rowsFilter(
  theme: CuratedTheme | null,
  ageClockS: number | null,
  hidden: ReadonlySet<string>
) {
  return theme
    ? buildTagVisibilityFilter(theme, hidden)
    : buildAgeVisibilityFilter(hidden, ageClockS);
}

export function mapPaint(
  theme: CuratedTheme | null,
  ageClockS: number | null,
  hidden: ReadonlySet<string>,
  highlightedId: string | null = null
): MapPaint {
  const ids = rowIds(theme);
  const highlighted =
    highlightedId !== null && ids.includes(highlightedId) && !hidden.has(highlightedId);
  return {
    theme,
    ageClockS,
    visibilityFilter: rowsFilter(theme, ageClockS, hidden),
    highlightFilter: highlighted
      ? rowsFilter(theme, ageClockS, new Set(ids.filter((id) => id !== highlightedId)))
      : undefined,
  };
}
