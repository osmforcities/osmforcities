import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, within } from "storybook/test";
import { InteractiveLegend } from "./interactive-legend";
import {
  BASEMAP_BACKGROUND,
  NUMERIC_RAMP,
  PALETTES,
  TAG_VALUE_COLORS,
  YES_NO_COLORS,
  type ValueColors,
} from "@/lib/map-palettes";
import { buildLegendRows, type LegendCategory } from "@/lib/curated-themes";

const YES_NO_SECTION = "yes/no (any other tag)";

const SECTIONS: Record<string, ValueColors> = {
  ...TAG_VALUE_COLORS,
  [YES_NO_SECTION]: YES_NO_COLORS,
  "numeric ramp (low to high)": Object.fromEntries(
    NUMERIC_RAMP.map((color, i) => [`step ${i + 1}`, color])
  ),
};

const legendRows = (field: string, colors: ValueColors): LegendCategory[] =>
  buildLegendRows(
    {
      field,
      colorMap: new Map(Object.entries(colors)),
      topValues: Object.keys(colors).map((value) => ({ value, count: 1 })),
      otherCount: 1,
      missingCount: 1,
      presorted: true,
    },
    {
      localizeValue: (value) => value,
      locale: "en",
      otherLabel: "Other",
      missingLabel: "Missing",
    }
  );

function MapMarks({ rows }: { rows: LegendCategory[] }) {
  return (
    <svg width={rows.length * 36} height={96} role="img" aria-label="Map marks">
      {rows.map(({ id, color }, i) => (
        <g key={id} transform={`translate(${i * 36 + 6} 6)`}>
          <rect width={24} height={24} fill={color} fillOpacity={0.7} />
          <path d="M0 52 L12 38 L24 52" stroke={color} strokeWidth={3} fill="none" />
          <circle cx={12} cy={74} r={4} fill={color} stroke={PALETTES.categorical.stroke} />
        </g>
      ))}
    </svg>
  );
}

function TagColorsGallery() {
  return (
    <div className="flex flex-wrap gap-6 p-6" style={{ background: BASEMAP_BACKGROUND }}>
      {Object.entries(SECTIONS).map(([tag, colors]) => {
        const rows = legendRows(tag, colors);
        return (
          <section key={tag} aria-label={tag} className="flex flex-col gap-2">
            <InteractiveLegend
              views={[{ id: tag, label: tag }]}
              activeViewId={tag}
              categories={rows}
              hiddenIds={new Set()}
              onViewChange={fn()}
              onToggle={fn()}
            />
            <MapMarks rows={rows} />
          </section>
        );
      })}
    </div>
  );
}

const meta = {
  title: "Dataset/TagColorsGallery",
  component: TagColorsGallery,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof TagColorsGallery>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllListedTags: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [tag, colors] of Object.entries(SECTIONS)) {
      const section = within(canvas.getByRole("region", { name: tag }));
      await expect(section.getAllByRole("checkbox")).toHaveLength(Object.keys(colors).length + 2);
    }
  },
};
