import type {
  ExpressionSpecification,
  FilterSpecification,
} from "maplibre-gl";
import type { FilterDimension, FilterDimensionValue } from "./filter-dimensions";
import { AGE_CATEGORY_ORDER, ageStep } from "./feature-age";
import {
  colorDistance,
  PALETTES,
  rampColor,
  RANK_COLORS,
  TAG_VALUE_COLORS,
  YES_NO_COLORS,
  type ValueColors,
} from "./map-palettes";

export type CuratedTheme = {
  field: string;
  /** lowercased value -> color, for topValues only */
  colorMap: Map<string, string>;
  /** The colored values: by count, ascending numbers, or a fixed list's values then others by count */
  topValues: Array<{ value: string; count: number }>;
  /** Features whose value falls beyond topValues */
  otherCount: number;
  /** Features lacking the tag entirely */
  missingCount: number;
  /** topValues are already in final display order; the legend must not re-sort them. */
  presorted: boolean;
};

/** One toggleable row of the active legend view. */
export type LegendCategory = {
  id: string;
  label: string;
  color: string;
  count: number;
  /** De-emphasize the label (synthetic rows like "Missing"). */
  muted?: boolean;
  hollow?: boolean;
};

/** Legend/category ids for the synthetic buckets of a tag view. */
export const OTHER_CATEGORY = "__other__";
export const MISSING_CATEGORY = "__missing__";

/** Values per theme that get their own color + legend row. */
export const TOP_VALUES_COUNT = 8;

const NUMBER_WITH_UNIT = /^(-?\d+(?:\.\d+)?)\s*(mph|km\/h|knots)?$/i;
const TO_KMH: Record<string, number> = { mph: 1.609, knots: 1.852 };

// A few words (maxspeed=walk) must not turn a numeric tag categorical; they go to Other
const MIN_NUMERIC_SHARE = 0.8;

export function numericValue(value: string): number | null {
  const match = NUMBER_WITH_UNIT.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * (TO_KMH[match[2]?.toLowerCase() ?? ""] ?? 1);
}

const countOf = (values: Array<{ count: number }>) =>
  values.reduce((sum, v) => sum + v.count, 0);

export function buildCuratedThemesFromDimensions(
  dimensions: FilterDimension[]
): CuratedTheme[] {
  return dimensions
    .filter((dim) => dim.kind === "tag")
    .map((dim) => {
      const fixedColors = Object.hasOwn(TAG_VALUE_COLORS, dim.key) ? TAG_VALUE_COLORS[dim.key] : undefined;
      if (fixedColors) return buildFixedColorTheme(dim, fixedColors);

      const selected = dim.values.slice(0, TOP_VALUES_COUNT);
      const numbers = selected.flatMap(({ value, count }) => {
        const number = numericValue(value);
        return number === null ? [] : [{ value, count, number }];
      });
      const isNumeric =
        numbers.length >= 2 && countOf(numbers) >= MIN_NUMERIC_SHARE * countOf(selected);
      const topValues = isNumeric
        ? numbers.sort((a, b) => a.number - b.number)
        : selected;
      return {
        field: dim.key,
        colorMap: isNumeric ? assignRampColors(numbers) : assignRankColors(selected),
        topValues,
        otherCount: countOf(dim.values) - countOf(topValues),
        missingCount: dim.missing,
        presorted: isNumeric,
      };
    });
}

function assignRampColors(
  numbers: Array<{ value: string; number: number }>
): Map<string, string> {
  const all = numbers.map((n) => n.number);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const position = (number: number) => (number - low) / (high - low || 1);
  return new Map(numbers.map(({ value, number }) => [value.toLowerCase(), rampColor(position(number))]));
}

function assignRankColors(
  values: Array<{ value: string; count: number }>
): Map<string, string> {
  let nextRankColor = 0;
  return new Map(
    values.map(({ value }) => {
      const lower = value.toLowerCase();
      const color = Object.hasOwn(YES_NO_COLORS, lower)
        ? YES_NO_COLORS[lower]
        : RANK_COLORS[nextRankColor++];
      return [lower, color];
    })
  );
}

// A rank color this close to a listed color in the same legend would read as that value
export const MIN_FALLBACK_DISTANCE = 20;

// Rare off-list values (crossing=zebra) stay in Other instead of growing the legend
const MIN_FALLBACK_SHARE = 0.01;

function buildFixedColorTheme(
  dim: FilterDimension,
  fixedColors: ValueColors
): CuratedTheme {
  const listOrder = Object.keys(fixedColors);
  const listPosition = (value: string) => listOrder.indexOf(value.toLowerCase());
  const minCount = MIN_FALLBACK_SHARE * countOf(dim.values);

  const pickSlots = (maxUnlisted: number) => {
    const listed: FilterDimensionValue[] = [];
    const unlisted: FilterDimensionValue[] = [];
    for (const v of dim.values) {
      if (listed.length + unlisted.length === TOP_VALUES_COUNT) break;
      if (listPosition(v.value) !== -1) listed.push(v);
      else if (v.count >= minCount && unlisted.length < maxUnlisted) unlisted.push(v);
    }
    listed.sort((a, b) => listPosition(a.value) - listPosition(b.value));
    const listedColors = listed.map((v) => fixedColors[v.value.toLowerCase()]);
    const fallbackColors = RANK_COLORS.filter((color) =>
      listedColors.every((listedColor) => colorDistance(color, listedColor) >= MIN_FALLBACK_DISTANCE)
    );
    return { listed, listedColors, unlisted, fallbackColors };
  };

  let slots = pickSlots(RANK_COLORS.length);
  while (slots.unlisted.length > slots.fallbackColors.length) {
    slots = pickSlots(slots.fallbackColors.length);
  }
  const { listed, listedColors, unlisted, fallbackColors } = slots;
  const topValues = [...listed, ...unlisted];
  return {
    field: dim.key,
    colorMap: new Map([
      ...listed.map(({ value }, i): [string, string] => [value.toLowerCase(), listedColors[i]]),
      ...unlisted.map(({ value }, i): [string, string] => [value.toLowerCase(), fallbackColors[i]]),
    ]),
    topValues,
    otherCount: countOf(dim.values) - countOf(topValues),
    missingCount: dim.missing,
    presorted: true,
  };
}

// Skips a theme with no colored values: it would open on an empty legend
export function findOpeningTheme(
  themes: CuratedTheme[],
  defaultView: string | null | undefined
): CuratedTheme | null {
  return (
    themes.find(
      (theme) => theme.field === defaultView && theme.topValues.length > 0
    ) ?? null
  );
}

// Localizers come from the caller so this stays free of next-intl
export function buildLegendRows(
  theme: CuratedTheme,
  opts: {
    localizeValue: (value: string) => string;
    locale: string;
    otherLabel: string;
    missingLabel: string;
  }
): LegendCategory[] {
  const rows: LegendCategory[] = theme.topValues.map(({ value, count }) => ({
    id: value.toLowerCase(),
    label: opts.localizeValue(value),
    color: theme.colorMap.get(value.toLowerCase())!,
    count,
  }));
  if (!theme.presorted) {
    rows.sort((a, b) => a.label.localeCompare(b.label, opts.locale));
  }
  if (theme.otherCount > 0) {
    rows.push({
      id: OTHER_CATEGORY,
      label: opts.otherLabel,
      color: PALETTES.categorical.other,
      count: theme.otherCount,
    });
  }
  if (theme.missingCount > 0) {
    rows.push({
      id: MISSING_CATEGORY,
      label: opts.missingLabel,
      color: PALETTES.categorical.missingRing,
      count: theme.missingCount,
      muted: true,
      hollow: true,
    });
  }
  return rows;
}

// The appended ";" gives single values a separator for index-of to find
const tagValue = (field: string) => [
  "let",
  "listValue",
  ["concat", ["to-string", ["get", field]], ";"],
  [
    "downcase",
    [
      "slice",
      ["var", "listValue"],
      0,
      ["index-of", ";", ["var", "listValue"]],
    ],
  ],
];

/** Features without a valid `_ts` fall in very-old, as in ageStep */
export function buildAgeVisibilityFilter(
  hidden: ReadonlySet<string>,
  clockS: number | null
): FilterSpecification | undefined {
  if (hidden.size === 0) return undefined;
  const [recent, medium, older, veryOld] = AGE_CATEGORY_ORDER;
  const filter = ageStep(
    {
      recent: !hidden.has(recent),
      medium: !hidden.has(medium),
      older: !hidden.has(older),
      "very-old": !hidden.has(veryOld),
    },
    clockS
  );
  // ageStep collapses to a bare boolean when every bucket is hidden; a filter
  // root must be an expression
  return (
    Array.isArray(filter) ? filter : ["literal", filter]
  ) as FilterSpecification;
}

/**
 * MapLibre filter hiding the given categories of a tag view. Category ids are
 * lowercased top values plus OTHER_CATEGORY / MISSING_CATEGORY. Returns
 * undefined when nothing is hidden.
 */
export function buildTagVisibilityFilter(
  theme: CuratedTheme,
  hidden: ReadonlySet<string>
): FilterSpecification | undefined {
  if (hidden.size === 0) return undefined;

  const top = theme.topValues.map((v) => v.value.toLowerCase());
  const visibleTop = top.filter((v) => !hidden.has(v));
  const hiddenTop = top.filter((v) => hidden.has(v));
  const otherVisible = !hidden.has(OTHER_CATEGORY);
  const missingVisible = !hidden.has(MISSING_CATEGORY);

  const matchParts: unknown[] = [];
  if (visibleTop.length > 0) matchParts.push(visibleTop, true);
  if (hiddenTop.length > 0) matchParts.push(hiddenTop, false);

  const valueVisibility = (
    matchParts.length > 0
      ? ["match", tagValue(theme.field), ...matchParts, otherVisible]
      : ["boolean", otherVisible]
  ) as ExpressionSpecification;

  return [
    "case",
    ["!", ["has", theme.field]],
    missingVisible,
    valueVisibility,
  ] as FilterSpecification;
}

/**
 * MapLibre color expression for a curated theme: top values get their palette
 * color, everything else the "other" gray, missing tags the lighter missing
 * gray. Applies to circle-color, line-color, and fill-color alike.
 */
export function buildCuratedColorExpression(theme: CuratedTheme): unknown[] {
  const valueColor =
    theme.colorMap.size > 0
      ? buildCuratedValueExpression(theme, (color) => color)
      : ["to-color", PALETTES.categorical.other];

  return whenTagMissing(
    theme,
    ["to-color", PALETTES.categorical.missing],
    valueColor
  );
}

/** A per-value expression for a curated theme, built from each value's palette color. */
export function buildCuratedValueExpression(
  theme: CuratedTheme,
  fromColor: (color: string) => unknown
): unknown {
  const matchParts = [...theme.colorMap].flatMap(([value, color]) => [
    value,
    fromColor(color),
  ]);
  const other = fromColor(PALETTES.categorical.other);
  return matchParts.length > 0
    ? ["match", tagValue(theme.field), ...matchParts, other]
    : other;
}

export function whenTagMissing(
  theme: CuratedTheme,
  missing: unknown,
  present: unknown
): unknown[] {
  return ["case", ["!", ["has", theme.field]], missing, present];
}
