import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import type { ComponentProps } from "react";
import { DashboardGrid } from "./dashboard-grid";

type GridDataset = ComponentProps<typeof DashboardGrid>["datasets"][number];

const saved = (
  id: string,
  name: string,
  tilesBadge: GridDataset["tilesBadge"]
): GridDataset => ({
  id,
  cityName: "Rotterdam",
  isActive: true,
  dataCount: 120,
  tilesBadge,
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

/** One badge per bake in flight or failed, none once a map shows. */
export const BadgeFollowsScreen: Story = {
  args: {
    datasets: [
      saved("bus-stops", "Bus stops", null),
      saved("benches", "Benches", "processing"),
      saved("buildings", "Buildings", "processing"),
      saved("trees", "Trees", "failed"),
      saved("parks", "Parks", null),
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
