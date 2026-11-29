import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { BreadcrumbNav } from "./breadcrumb-nav";

const meta: Meta<typeof BreadcrumbNav> = {
  title: "UI/BreadcrumbNav",
  component: BreadcrumbNav,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    items: [{ label: "Home", href: "/" }, { label: "Topic", href: "/topic" }, { label: "Dataset" }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const home = canvas.getByText("Home").getBoundingClientRect();
    const dataset = canvas.getByText("Dataset").getBoundingClientRect();
    await expect(home.left).toBeLessThan(dataset.left);
  },
};

export const RightToLeft: Story = {
  decorators: [(Story) => <div dir="rtl"><Story /></div>],
  parameters: { a11y: { test: "error" } },
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const home = canvas.getByText("Home").getBoundingClientRect();
    const dataset = canvas.getByText("Dataset").getBoundingClientRect();
    await expect(home.left).toBeGreaterThan(dataset.left);
    const chevron = canvasElement.querySelector("svg.lucide-chevron-right") as SVGElement;
    await expect(getComputedStyle(chevron).scale).toMatch(/^-1/);
  },
};
