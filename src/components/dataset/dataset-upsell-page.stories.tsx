import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { DatasetUpsellPage } from "./dataset-upsell-page";
import { NavBarView } from "@/components/nav-bar-view";
import { getTemplateIcon } from "@/lib/category-icons";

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
    title: "Fire hydrants in San Francisco",
    description: "Pillar or underground outlets firefighters connect hoses to",
    icon: getTemplateIcon("fire-hydrants", "firefighting"),
    areaName: "San Francisco",
    areaId: "111968",
    returnTo: "/en/area/111968/dataset/fire-hydrants",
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
      canvas.getByText(
        "Pillar or underground outlets firefighters connect hoses to. Mapped by the OpenStreetMap community."
      )
    ).toBeVisible();
    const signIn = canvas.getByRole("link", { name: "Sign in to see the map" });
    await expect(signIn).toHaveAttribute("href", expect.stringContaining("/enter?"));
    await expect(signIn).toHaveAttribute(
      "href",
      expect.stringContaining(
        `returnTo=${encodeURIComponent("/en/area/111968/dataset/fire-hydrants")}`
      )
    );
    await expect(canvas.queryByText(/sign-in link by email/)).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Browse other datasets in San Francisco" })
    ).toHaveAttribute("href", expect.stringMatching(/\/area\/111968$/));

    await expect(canvas.queryByRole("button", { name: "Query" })).not.toBeInTheDocument();
  },
};

export const NoDescription: Story = {
  args: { title: "Buildings in San Francisco", description: null },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Buildings in San Francisco" })
    ).toBeVisible();
    await expect(canvas.queryByTestId("dataset-template-description")).toBeNull();
    await expect(canvas.getByText("Mapped by the OpenStreetMap community.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Sign in to see the map" })).toBeVisible();
  },
};
