import { describe, it, expect } from "vitest";
import {
  BASEMAP_BACKGROUND,
  NUMERIC_RAMP,
  PALETTES,
  RANK_COLORS,
  TAG_VALUE_COLORS,
  YES_NO_COLORS,
  type ValueColors,
} from "../map-palettes";
import { AGE_COLORS } from "@/components/dataset/map/layers/map-style";

type Rgb = [number, number, number];
type Matrix = [Rgb, Rgb, Rgb];

// WCAG 1.4.11 non-text contrast
const MIN_CONTRAST = 3;
// Majority backdrops (minor streets, asphalt) may stay light so the rest reads against them
const QUIET_VALUES: Record<string, string[]> = {
  highway: ["unclassified", "residential", "living_street", "footway"],
  surface: ["asphalt", "concrete", "paving_stones"],
  footway: ["sidewalk"],
};
const QUIET_MIN_CONTRAST = 2;
// CIE76 distance two legend swatches need to read as different colors
const MIN_DELTA_E = 10;

// Machado, Oliveira & Fernandes 2009, severity 1.0, on linear RGB
const COLOR_VISION: Record<string, Matrix | null> = {
  normal: null,
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

const toLinearRgb = (hex: string): Rgb =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;

const multiply = (m: Matrix, v: Rgb): Rgb =>
  m.map((row) => Math.min(1, Math.max(0, row[0] * v[0] + row[1] * v[1] + row[2] * v[2]))) as Rgb;

const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(toLinearRgb(a)), luminance(toLinearRgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const toLab = ([r, g, b]: Rgb): Rgb => {
  const xyz = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
  ].map((t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116));
  return [116 * xyz[1] - 16, 500 * (xyz[0] - xyz[1]), 200 * (xyz[1] - xyz[2])];
};

const deltaE = (a: string, b: string, vision: Matrix | null) => {
  const see = (hex: string) => toLab(vision ? multiply(vision, toLinearRgb(hex)) : toLinearRgb(hex));
  const [la, lb] = [see(a), see(b)];
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
};

const LISTS: Record<string, ValueColors> = {
  ...TAG_VALUE_COLORS,
  "yes/no pair": YES_NO_COLORS,
  "last edited age": AGE_COLORS,
  "numeric ramp": Object.fromEntries(NUMERIC_RAMP.map((color, i) => [`step ${i + 1}`, color])),
  "rank colors with the yes/no pair": {
    ...Object.fromEntries(RANK_COLORS.map((color, i) => [`rank ${i + 1}`, color])),
    ...YES_NO_COLORS,
  },
};

describe.each(Object.entries(LISTS))("%s colors", (tag, colors) => {
  it(`reach ${MIN_CONTRAST}:1 contrast on the basemap, ${QUIET_MIN_CONTRAST}:1 for quiet values`, () => {
    const minimum = (value: string) =>
      QUIET_VALUES[tag]?.includes(value) ? QUIET_MIN_CONTRAST : MIN_CONTRAST;
    const low = Object.entries(colors)
      .map(([value, color]) => ({ value, ratio: +contrast(color, BASEMAP_BACKGROUND).toFixed(2) }))
      .filter(({ value, ratio }) => ratio < minimum(value));
    expect(low).toEqual([]);
  });

  it.each(Object.keys(COLOR_VISION))("stay apart from each other and the grays (%s)", (vision) => {
    const swatches = {
      ...colors,
      Other: PALETTES.categorical.other,
      Missing: PALETTES.categorical.missing,
    };
    const entries = Object.entries(swatches);
    const close = entries.flatMap(([a, colorA], i) =>
      entries
        .slice(i + 1)
        .map(([b, colorB]) => ({ pair: `${a}/${b}`, deltaE: +deltaE(colorA, colorB, COLOR_VISION[vision]).toFixed(1) }))
        .filter(({ deltaE }) => deltaE < MIN_DELTA_E)
    );
    expect(close).toEqual([]);
  });
});

describe("numeric ramp", () => {
  it("gets darker at every step, so low to high reads as light to dark", () => {
    const lightness = NUMERIC_RAMP.map((color) => toLab(toLinearRgb(color))[0]);
    const notDarker = lightness.slice(1).filter((l, i) => l >= lightness[i]);
    expect(notDarker).toEqual([]);
  });
});

describe("rank colors", () => {
  it("never read as the Other or Missing gray", () => {
    const grays = [PALETTES.categorical.other, PALETTES.categorical.missing];
    const grayLooking = RANK_COLORS.filter((color) =>
      grays.some((gray) => deltaE(color, gray, null) < MIN_DELTA_E * 2)
    );
    expect(grayLooking).toEqual([]);
  });
});
