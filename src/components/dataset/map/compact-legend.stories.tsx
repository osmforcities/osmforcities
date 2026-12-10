import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { CompactLegend } from "./compact-legend";
import { AGE_COLORS } from "./layers/map-style";
import { PALETTES } from "@/lib/map-palettes";
import { OTHER_CATEGORY, MISSING_CATEGORY } from "@/lib/curated-themes";

const meta = {
  title: "Dataset/CompactLegend",
  component: CompactLegend,
  parameters: { layout: "centered" },
} satisfies Meta<typeof CompactLegend>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AgeView: Story = {
  args: {
    title: "Last Edited",
    rows: [
      { id: "recent", label: "≤ 7 days ago", color: AGE_COLORS.recent },
      { id: "medium", label: "8-30 days ago", color: AGE_COLORS.medium },
      { id: "older", label: "31-90 days ago", color: AGE_COLORS.older },
      { id: "very-old", label: "> 90 days ago", color: AGE_COLORS["very-old"] },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Last Edited")).toBeVisible();
    await expect(canvas.getByText("> 90 days ago")).toBeVisible();
  },
};

export const TagViewWithOtherAndMissing: Story = {
  args: {
    title: "Building type",
    rows: [
      { id: "apartments", label: "apartments", color: PALETTES.categorical.tableau10[0] },
      { id: "house", label: "house", color: PALETTES.categorical.tableau10[1] },
      { id: OTHER_CATEGORY, label: "Other", color: PALETTES.categorical.other },
      {
        id: MISSING_CATEGORY,
        label: "Not specified",
        color: PALETTES.categorical.missingRing,
        hollow: true,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Building type")).toBeVisible();
    await expect(canvas.getByText("apartments")).toBeVisible();
    await expect(canvas.getByText("Not specified")).toBeVisible();
    await expect(canvas.queryByText("Last Edited")).toBeNull();
    const swatch = (label: string) =>
      canvas.getByText(label).previousElementSibling as HTMLElement;
    await expect(swatch("Not specified").style.backgroundColor).toBe("rgb(255, 255, 255)");
    await expect(swatch("apartments").style.backgroundColor).not.toBe("rgb(255, 255, 255)");
  },
};

export const HighlightsRowOnHover: Story = {
  args: {
    ...TagViewWithOtherAndMissing.args,
    onHighlight: fn(),
  },
  play: async ({ args, canvas }) => {
    const row = canvas.getByText("house").parentElement!;
    await userEvent.hover(row);
    await expect(args.onHighlight).toHaveBeenLastCalledWith("house");
    await userEvent.unhover(row);
    await expect(args.onHighlight).toHaveBeenLastCalledWith(null);
  },
};
