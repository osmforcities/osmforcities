import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
  InteractiveLegend,
  type LegendCategory,
  type LegendViewOption,
} from "./interactive-legend";
import { AGE_COLORS } from "./layers/map-style";
import { PALETTES } from "@/lib/map-palettes";
import { OTHER_CATEGORY, MISSING_CATEGORY } from "@/lib/curated-themes";

const ageView: LegendViewOption = { id: "age", label: "Last Edited" };
const surfaceView: LegendViewOption = { id: "surface", label: "surface" };

const ageCategories: LegendCategory[] = [
  { id: "recent", label: "≤ 7 days ago", color: AGE_COLORS.recent, count: 12 },
  { id: "medium", label: "8-30 days ago", color: AGE_COLORS.medium, count: 45 },
  { id: "older", label: "31-90 days ago", color: AGE_COLORS.older, count: 130 },
  {
    id: "very-old",
    label: "> 90 days ago",
    color: AGE_COLORS["very-old"],
    count: 2418,
  },
];

const surfaceCategories: LegendCategory[] = [
  { id: "asphalt", label: "asphalt", color: PALETTES.categorical.tableau10[0], count: 820 },
  { id: "paving_stones", label: "paving_stones", color: PALETTES.categorical.tableau10[1], count: 240 },
  { id: "concrete", label: "concrete", color: PALETTES.categorical.tableau10[2], count: 96 },
  { id: "sand", label: "sand", color: PALETTES.categorical.tableau10[3], count: 12 },
  { id: OTHER_CATEGORY, label: "Other", color: PALETTES.categorical.other, count: 31 },
  { id: MISSING_CATEGORY, label: "Not specified", color: PALETTES.categorical.missingRing, count: 1406, muted: true, hollow: true },
];

/** Stateful wrapper so toggles and view switches work in the story canvas. */
function LegendPlayground({
  views,
  categoriesByView,
  initialHidden = [],
}: {
  views: LegendViewOption[];
  categoriesByView: Record<string, LegendCategory[]>;
  initialHidden?: string[];
}) {
  const [activeViewId, setActiveViewId] = useState(views[0].id);
  const [hidden, setHidden] = useState(new Set(initialHidden));

  return (
    <InteractiveLegend
      views={views}
      activeViewId={activeViewId}
      categories={categoriesByView[activeViewId]}
      hiddenIds={hidden}
      onViewChange={(viewId) => {
        setActiveViewId(viewId);
        setHidden(new Set());
      }}
      onToggle={(id) =>
        setHidden((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        })
      }
    />
  );
}

const meta = {
  title: "Dataset/InteractiveLegend",
  component: InteractiveLegend,
  parameters: { layout: "centered" },
} satisfies Meta<typeof InteractiveLegend>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AgeView: Story = {
  args: {
    views: [ageView],
    activeViewId: "age",
    categories: ageCategories,
    hiddenIds: new Set<string>(),
    onViewChange: fn(),
    onToggle: fn(),
  },
};

export const TagViewWithOtherAndMissing: Story = {
  args: {
    views: [ageView, surfaceView],
    activeViewId: "surface",
    categories: surfaceCategories,
    hiddenIds: new Set<string>(),
    onViewChange: fn(),
    onToggle: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const swatch = (name: RegExp) =>
      canvas
        .getByRole("checkbox", { name })
        .closest("label")!
        .querySelector<HTMLElement>("span[aria-hidden]")!;
    const missing = canvas.getByRole("checkbox", { name: /Not specified/ });
    await expect(missing).toBeChecked();
    await expect(swatch(/Not specified/).style.backgroundColor).toBe("rgb(255, 255, 255)");
    await expect(swatch(/asphalt/).style.backgroundColor).not.toBe("rgb(255, 255, 255)");
  },
};

export const SomeCategoriesHidden: Story = {
  args: {
    views: [ageView],
    activeViewId: "age",
    categories: ageCategories,
    hiddenIds: new Set(["older", "very-old"]),
    onViewChange: fn(),
    onToggle: fn(),
  },
};

export const AllHidden: Story = {
  args: {
    views: [ageView, surfaceView],
    activeViewId: "surface",
    categories: surfaceCategories,
    hiddenIds: new Set(surfaceCategories.map((c) => c.id)),
    onViewChange: fn(),
    onToggle: fn(),
  },
};

const expectOffsetRing = (element: Element) =>
  expect(getComputedStyle(element).boxShadow).toMatch(
    /rgb\(255, 255, 255\) 0px 0px 0px 2px, rgb\(\d+, \d+, \d+\) 0px 0px 0px 4px/
  );

/** Tab focus draws the ring with a white gap, and Hide/Show legend hand focus to each other. */
export const KeyboardFocus: Story = {
  args: {
    views: [ageView, surfaceView],
    activeViewId: "age",
    categories: ageCategories,
    hiddenIds: new Set<string>(),
    onViewChange: fn(),
    onToggle: fn(),
  },
  play: async ({ canvasElement, canvas }) => {
    await expect(canvasElement.contains(document.activeElement)).toBe(false);

    await userEvent.tab();
    const viewSelect = canvas.getByRole("combobox", { name: "Color by" });
    await expect(viewSelect).toHaveFocus();
    await expectOffsetRing(viewSelect);

    await userEvent.tab();
    const collapse = canvas.getByRole("button", { name: "Hide legend" });
    await expect(collapse).toHaveFocus();
    await expectOffsetRing(collapse);

    await userEvent.tab();
    const firstRow = canvas.getByRole("checkbox", { name: /7 days ago/ });
    await expect(firstRow).toHaveFocus();
    await expectOffsetRing(canvas.getByText("≤ 7 days ago").closest("label")!);

    await userEvent.tab({ shift: true });
    await userEvent.keyboard("{Enter}");
    const expand = canvas.getByRole("button", { name: "Show legend" });
    await expect(expand).toHaveFocus();
    await expectOffsetRing(expand);

    await userEvent.keyboard("{Enter}");
    const collapseAgain = canvas.getByRole("button", { name: "Hide legend" });
    await expect(collapseAgain).toHaveFocus();
    await expectOffsetRing(collapseAgain);
  },
};

export const SmallScreenCollapseTakesNoFocus: Story = {
  args: {
    views: [ageView],
    activeViewId: "age",
    categories: ageCategories,
    hiddenIds: new Set<string>(),
    onViewChange: fn(),
    onToggle: fn(),
  },
  beforeEach: () => {
    const original = window.matchMedia;
    window.matchMedia = () => ({ matches: true }) as MediaQueryList;
    return () => {
      window.matchMedia = original;
    };
  },
  play: async ({ canvasElement, canvas }) => {
    await canvas.findByRole("button", { name: "Show legend" });
    await expect(canvasElement.contains(document.activeElement)).toBe(false);
  },
};

export const Interactive: Story = {
  args: {
    views: [ageView, surfaceView],
    activeViewId: "age",
    categories: ageCategories,
    hiddenIds: new Set<string>(),
    onViewChange: fn(),
    onToggle: fn(),
  },
  render: () => (
    <LegendPlayground
      views={[ageView, surfaceView]}
      categoriesByView={{ age: ageCategories, surface: surfaceCategories }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const recentRow = canvas.getByRole("checkbox", { name: /7 days ago/ });
    await expect(recentRow).toBeChecked();
    await userEvent.click(recentRow);
    await expect(recentRow).not.toBeChecked();

    const viewSelect = canvas.getByRole("combobox", { name: "Color by" });
    await userEvent.selectOptions(viewSelect, "surface");
    await expect(
      canvas.getByRole("checkbox", { name: /asphalt/ })
    ).toBeChecked();
  },
};

export const HighlightsRowOnHoverAndFocus: Story = {
  args: {
    views: [ageView],
    activeViewId: "age",
    categories: ageCategories,
    hiddenIds: new Set<string>(),
    onViewChange: fn(),
    onToggle: fn(),
    onHighlight: fn(),
  },
  play: async ({ args, canvas }) => {
    const row = (name: RegExp) => canvas.getByRole("checkbox", { name }).closest("label")!;

    await userEvent.hover(row(/8-30 days ago/));
    await expect(args.onHighlight).toHaveBeenLastCalledWith("medium");
    await userEvent.unhover(row(/8-30 days ago/));
    await expect(args.onHighlight).toHaveBeenLastCalledWith(null);

    await userEvent.tab();
    await userEvent.tab();
    await expect(args.onHighlight).toHaveBeenLastCalledWith("recent");
    await userEvent.tab();
    await expect(args.onHighlight).toHaveBeenLastCalledWith("medium");
    await userEvent.tab();
    await expect(args.onHighlight).toHaveBeenLastCalledWith("older");

    await userEvent.hover(row(/7 days ago/));
    await expect(args.onHighlight).toHaveBeenLastCalledWith("recent");
    await userEvent.unhover(row(/7 days ago/));
    await expect(args.onHighlight).toHaveBeenLastCalledWith("older");

    await userEvent.click(row(/8-30 days ago/));
    await userEvent.click(row(/8-30 days ago/));
    await userEvent.unhover(row(/8-30 days ago/));
    await expect(args.onHighlight).toHaveBeenLastCalledWith(null);
  },
};
