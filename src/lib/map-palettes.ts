const GRAY_400 = '#9ca3af';

/**
 * Color palettes for curated map themes.
 *
 * Tableau 10: color-blind friendly palette with high perceptual uniformity.
 */
export const PALETTES = {
  /**
   * Categorical colors - Tableau 10 palette with grays for "other"/"missing".
   */
  categorical: {
    tableau10: [
      '#4e79a7', // blue
      '#f28e2c', // orange
      '#e15759', // red
      '#76b7b2', // cyan
      '#59a14f', // green
      '#edc948', // yellow
      '#b07aa1', // purple
      '#ff9da7', // pink
      '#9c755f', // brown
      '#bab0ac', // gray
    ] as const,
    other: GRAY_400, // for values beyond the top colors
    missing: '#d1d5db', // for features lacking the tag entirely
    missingRing: GRAY_400, // ring vs solid tells it apart from other
    hollowFill: '#ffffff',
    stroke: 'rgba(255, 255, 255, 0.8)', // for categorical point stroke
  },
} as const;

/** OpenFreeMap positron background, the surface every data color sits on. */
export const BASEMAP_BACKGROUND = '#f2f3f0';

export type ValueColors = Record<string, string>;

// Never gray: gray means Other/Missing
export const YES_NO_COLORS: ValueColors = {
  yes: '#3c78ac',
  no: '#c06400',
};

// Tableau 10 hues minus blue, orange (yes/no) and gray (Other), darkened for 3:1; red last since the first color paints the majority
export const RANK_COLORS = [
  '#826046',
  '#349284',
  '#9e6d99',
  '#71661f',
  '#4f943b',
  '#17607d',
  '#b86275',
  '#d04d5c',
];

// Light to dark for low to high numbers; the hue turns gold to indigo since one hue can't keep 8 steps apart for color-blind readers
export const NUMERIC_RAMP = [
  '#a18b34',
  '#a17241',
  '#aa5316',
  '#a53236',
  '#7d3b43',
  '#7b0e4f',
  '#501b64',
  '#360070',
];

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The ramp color at t (0 = lowest value, 1 = highest), blended between neighbouring steps. */
export function rampColor(t: number): string {
  const position = Math.min(Math.max(t, 0), 1) * (NUMERIC_RAMP.length - 1);
  const step = Math.floor(position);
  const blend = position - step;
  if (blend === 0) return NUMERIC_RAMP[step];
  const [from, to] = [channels(NUMERIC_RAMP[step]), channels(NUMERIC_RAMP[step + 1])];
  return `#${from
    .map((c, i) => Math.round(c * (1 - blend) + to[i] * blend).toString(16).padStart(2, '0'))
    .join('')}`;
}

export const linearRgb = (hex: string): [number, number, number] =>
  channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];

export const labFromLinear = ([r, g, b]: [number, number, number]) => {
  const [x, y, z] = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
  ].map((t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};

/** CIE76 distance: about 10 is the least two legend swatches need to read as different colors. */
export function colorDistance(a: string, b: string): number {
  const [la, lb] = [labFromLinear(linearRgb(a)), labFromLinear(linearRgb(b))];
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
}

// Wheelmap grades (Radix grass9, orange9, ruby9), darkened for contrast
const ACCESS_GOOD = '#379747';
const ACCESS_PARTIAL = '#d54e00';
const ACCESS_BAD = '#d14968';

// yes is a service to the visitor, so it reads as go
const SERVICE_YES_NO: ValueColors = { yes: ACCESS_GOOD, no: ACCESS_BAD };

// Key order is legend order
export const TAG_VALUE_COLORS: Record<string, ValueColors> = {
  // OSM Carto water blues, man-made bodies toward violet, wastewater brown
  water: {
    lake: '#2e5189',
    pond: '#6583a8',
    river: '#1a87e6',
    oxbow: '#009189',
    reservoir: '#564ca8',
    basin: '#8a5fb0',
    canal: '#242f89',
    wastewater: '#8c5a2b',
  },
  // OSM Carto wetland greens, coastal types toward teal and gray
  wetland: {
    bog: '#624918',
    swamp: '#3a7240',
    marsh: '#619039',
    wet_meadow: '#7e8919',
    reedbed: '#825d11',
    mangrove: '#14532d',
    saltmarsh: '#298c9c',
    tidalflat: '#796977',
  },
  // OSM Carto forest green, blue-green for conifers
  leaf_type: {
    broadleaved: '#3f8f3a',
    needleleaved: '#1f5f5b',
    mixed: '#828721',
    palm: '#954300',
    leafless: '#89684b',
  },
  // the crop's fruit or leaf color
  trees: {
    olive_trees: '#798a24',
    coffea_plants: '#683a24',
    oil_palms: '#af2101',
    apple_trees: '#ad2840',
    banana_plants: '#83672b',
    tea_plants: '#2f9d5a',
    coconut_palms: '#0f6e78',
    orange_trees: '#d54e00',
  },
  // the common paved surfaces light as the backdrop, sett in brick, unpaved in StreetComplete hues
  surface: {
    asphalt: '#93acc9',
    concrete: '#baab9a',
    paving_stones: '#cc9ae6',
    sett: '#a76558',
    compacted: '#209670',
    fine_gravel: '#477e76',
    gravel: '#bb3ca4',
    ground: '#c35f41',
    dirt: '#7f2c04',
    grass: '#6e8e02',
    sand: '#7c660e',
  },
  // good-to-bad traffic light: greens, olive, oranges, reds
  smoothness: {
    excellent: '#02642c',
    good: '#0f9952',
    intermediate: '#748c1c',
    bad: '#956e33',
    very_bad: '#cc5903',
    horrible: '#a83208',
    very_horrible: '#a70023',
    impassable: '#4a0a0a',
  },
  // road classes in OSM Carto order, warm main roads over light minor streets; then paths, footway light as their majority
  highway: {
    motorway: '#b80031',
    trunk: '#a9360c',
    primary: '#b36e17',
    secondary: '#7c8653',
    tertiary: '#396b31',
    unclassified: '#8baecc',
    residential: '#808db1',
    living_street: '#bb94e0',
    pedestrian: '#7a3f73',
    cycleway: '#1f6fb2',
    footway: '#e8989c',
    path: '#9a7b3c',
    steps: '#2f8f8a',
    bridleway: '#593716',
  },
  // open to closed: Wheelmap greens to reds
  access: {
    yes: '#007936',
    public: '#079678',
    permissive: '#63903a',
    destination: '#1a87e6',
    customers: '#a37900',
    permit: '#b13600',
    private: '#da3d5f',
    no: '#5c1010',
  },
  wheelchair: {
    yes: ACCESS_GOOD,
    designated: '#1f6b3b',
    limited: ACCESS_PARTIAL,
    no: ACCESS_BAD,
  },
  tactile_paving: {
    yes: ACCESS_GOOD,
    partial: ACCESS_PARTIAL,
    incorrect: '#bf39a5',
    no: ACCESS_BAD,
  },
  'traffic_signals:sound': {
    yes: ACCESS_GOOD,
    walk: ACCESS_PARTIAL,
    locate: '#1a87e6',
    no: ACCESS_BAD,
  },
  changing_table: {
    yes: ACCESS_GOOD,
    limited: ACCESS_PARTIAL,
    no: ACCESS_BAD,
  },
  lit: SERVICE_YES_NO,
  shelter: SERVICE_YES_NO,
  bench: SERVICE_YES_NO,
  covered: SERVICE_YES_NO,
  outdoor_seating: SERVICE_YES_NO,
  indoor_seating: SERVICE_YES_NO,
  internet_access: SERVICE_YES_NO,
  takeaway: SERVICE_YES_NO,
  delivery: SERVICE_YES_NO,
  // free is the visitor's good side; paid is amber, not red
  fee: { no: ACCESS_GOOD, yes: ACCESS_PARTIAL },
  // signalled, marked (uncontrolled is the older tag for marked), bare
  crossing: {
    traffic_signals: '#2f8a3f',
    marked: '#1f5fa8',
    uncontrolled: '#4f86c6',
    unmarked: '#b87400',
  },
  // the court or field itself: grass, clay, tartan, sand; rarer sports fall back to rank colors
  sport: {
    soccer: '#14742f',
    tennis: '#bb5a14',
    basketball: '#84461a',
    table_tennis: '#4880c6',
    athletics: '#bc3857',
    boules: '#947d4c',
    multi: '#728c2b',
    handball: '#6a4fa8',
    volleyball: '#9952a0',
  },
  // sidewalk light as the majority backdrop
  footway: {
    sidewalk: '#dca088',
    crossing: '#1f5fa8',
    traffic_island: '#2f8f8a',
    link: '#71661f',
    access_aisle: '#7a3f73',
  },
};
