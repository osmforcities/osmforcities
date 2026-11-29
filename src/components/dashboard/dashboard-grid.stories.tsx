import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import type { ComponentProps } from "react";
import { DashboardGrid } from "./dashboard-grid";

type GridDataset = ComponentProps<typeof DashboardGrid>["datasets"][number];

const saved = (
  id: string,
  name: string,
  screen: GridDataset["screen"]
): GridDataset => ({
  id,
  cityName: "Rotterdam",
  isActive: true,
  dataCount: 120,
  screen,
  template: { id, name, category: { slug: "mobility" } },
  area: { id: 324431, name: "Rotterdam", countryCode: "NL" },
});

const meta: Meta<typeof DashboardGrid> = {
  title: "Dashboard/DashboardGrid",
  component: DashboardGrid,
  args: { saveLimit: 10 },
};

export default meta;
type Story = StoryObj<typeof meta>;

/** The badge follows the screen each dataset shows: quiet once it has a map. */
export const BadgeFollowsScreen: Story = {
  args: {
    datasets: [
      saved("bus-stops", "Bus stops", "map"),
      saved("benches", "Benches", "counting"),
      saved("buildings", "Buildings", "baking"),
      saved("trees", "Trees", "countFailed"),
      saved("parks", "Parks", "empty"),
    ],
  },
  play: async ({ canvas }) => {
    const card = (name: string) =>
      within(canvas.getByRole("row", { name: new RegExp(name) }));
    await expect(card("Bus stops").queryByText(/^Tiles/)).not.toBeInTheDocument();
    await expect(card("Parks").queryByText(/^Tiles/)).not.toBeInTheDocument();
    await expect(card("Benches").getByText("Tiles processing")).toBeInTheDocument();
    await expect(card("Buildings").getByText("Tiles processing")).toBeInTheDocument();
    await expect(card("Trees").getByText("Tiles failed")).toBeInTheDocument();
  },
};
