import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { DashboardTabs } from "./dashboard-tabs";

const meta: Meta<typeof DashboardTabs> = {
  title: "Dashboard/DashboardTabs",
  component: DashboardTabs,
  parameters: { a11y: { test: "error" } },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Member: Story = {
  args: { isAdmin: false, context: "dashboard" },
  play: async ({ canvas }) => {
    const nav = canvas.getByRole("navigation", { name: "Dashboard" });
    await expect(nav).toBeInTheDocument();
    await expect(canvas.getAllByRole("link")).toHaveLength(1);
    await expect(canvas.getByRole("link", { name: /^Following/ })).toHaveAttribute("aria-current", "page");
  },
};

export const AdminOnUsers: Story = {
  args: { isAdmin: true, context: "admin-users", activeTab: "users" },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("link")).toHaveLength(4);
    await expect(canvas.getByRole("link", { name: /^Users/ })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("link", { name: /^Following/ })).not.toHaveAttribute("aria-current");
    await expect(canvas.getByRole("link", { name: /^Templates/ })).toHaveAttribute("href", "/en/templates");
  },
};
