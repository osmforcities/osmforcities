import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { NavBarView } from "@/components/nav-bar-view";
import { AreaSignInPage } from "./area-sign-in-page";

const meta = {
  title: "Pages/AreaSignInPage",
  component: AreaSignInPage,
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
} satisfies Meta<typeof AreaSignInPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A signed-out visitor opened a topic page of an Area with no stored details. */
export const AreaNotStored: Story = {
  parameters: {
    nextjs: { navigation: { pathname: "/en/area/5400890/topics/mobility" } },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Sign in to see this area" })
    ).toBeVisible();
    await expect(
      canvas.getByText("Mapped by the OpenStreetMap community.")
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Continue with email" })
    ).toHaveAttribute(
      "href",
      "/en/enter?returnTo=%2Fen%2Farea%2F5400890%2Ftopics%2Fmobility"
    );
  },
};

/** Opened on a dataset page: signing in returns to that dataset. */
export const DatasetOfAreaNotStored: Story = {
  parameters: {
    nextjs: {
      navigation: { pathname: "/en/area/5400890/dataset/drinking-water" },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Continue with email" })
    ).toHaveAttribute(
      "href",
      "/en/enter?returnTo=%2Fen%2Farea%2F5400890%2Fdataset%2Fdrinking-water"
    );
  },
};
