import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { DatasetUpsellPage } from "./dataset-upsell-page";
import { TemplateSummary } from "./template-summary";
import { NavBarView } from "@/components/nav-bar-view";

const sanFranciscoHydrants = {
  description: "Pillar or underground outlets firefighters connect hoses to",
  query:
    '[out:json];\nrel(111968);\nmap_to_area -> .searchArea;\nnwr["emergency"="fire_hydrant"](area.searchArea);\nout geom meta;',
  category: { slug: "firefighting" },
  areaName: "San Francisco",
  categoryHref: "/area/111968/topics/emergency/firefighting",
};

const meta = {
  title: "Pages/DatasetUpsellPage",
  component: DatasetUpsellPage,
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  decorators: [
    (Story) => (
      <div className="min-h-screen flex flex-col">
        <NavBarView isLoggedIn={false} />
        <main className="flex-1">
          <Story />
        </main>
      </div>
    ),
  ],
  args: {
    datasetName: "Fire hydrants",
    areaName: "San Francisco",
    areaId: "111968",
    returnTo: "/en/area/111968/dataset/fire-hydrants",
    summary: <TemplateSummary {...sanFranciscoHydrants} timestamps={null} />,
  },
} satisfies Meta<typeof DatasetUpsellPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedOut: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Fire hydrants in San Francisco" })
    ).toBeVisible();
    await expect(
      canvas.getByText("Pillar or underground outlets firefighters connect hoses to")
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: /Firefighting datasets in San Francisco/ })
    ).toHaveAttribute(
      "href",
      expect.stringContaining("/area/111968/topics/emergency/firefighting")
    );
    await expect(canvas.getByRole("button", { name: "Query" })).toBeVisible();
    await expect(canvas.queryByText(/not available yet/)).not.toBeInTheDocument();

    await expect(canvas.getByText(/^Sign in to view/)).toBeVisible();
    const signIn = canvas.getByRole("link", { name: "Continue with email" });
    await expect(signIn).toHaveAttribute("href", expect.stringContaining("/enter?"));
    await expect(signIn).toHaveAttribute(
      "href",
      expect.stringContaining(
        `returnTo=${encodeURIComponent("/en/area/111968/dataset/fire-hydrants")}`
      )
    );
    await expect(canvas.getByRole("link", { name: "Back" })).toHaveAttribute(
      "href",
      expect.stringContaining("/area/111968")
    );
  },
};
