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
  globals: { locale: "ar" },
  args: {
    items: [{ label: "الرئيسية", href: "/" }, { label: "الموضوع", href: "/topic" }, { label: "مجموعة البيانات" }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(document.documentElement.dir).toBe("rtl");
    const home = canvas.getByText("الرئيسية").getBoundingClientRect();
    const dataset = canvas.getByText("مجموعة البيانات").getBoundingClientRect();
    await expect(home.left).toBeGreaterThan(dataset.left);
    const chevron = canvasElement.querySelector("svg.lucide-chevron-right") as SVGElement;
    await expect(getComputedStyle(chevron).scale).toMatch(/^-1/);
  },
};
