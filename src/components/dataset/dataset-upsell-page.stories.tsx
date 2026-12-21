import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, type Mock } from "storybook/test";
import { DatasetUpsellPage } from "./dataset-upsell-page";
import { NavBarView } from "@/components/nav-bar-view";
import { getTemplateIcon } from "@/lib/category-icons";

let fetchMock: Mock;

const stubFetch = (status: number) => () => {
  const original = globalThis.fetch;
  fetchMock = fn(async () => Response.json({}, { status }));
  globalThis.fetch = fetchMock;
  return () => {
    globalThis.fetch = original;
  };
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
    await expect(canvas.getByRole("heading", { level: 2, name: "Sign in to see the map" })).toBeVisible();
    await expect(canvas.getByPlaceholderText("Email")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Continue" })).toBeVisible();
    await expect(
      canvas.queryByRole("link", { name: "Sign in to see the map" })
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Browse other datasets in San Francisco" })
    ).toHaveAttribute("href", expect.stringMatching(/\/area\/111968$/));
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
    await expect(canvas.getByPlaceholderText("Email")).toBeVisible();
  },
};

export const Sent: Story = {
  beforeEach: stubFetch(200),
  play: async ({ canvas, userEvent }) => {
    await userEvent.clear(canvas.getByPlaceholderText("Email"));
    await userEvent.type(canvas.getByPlaceholderText("Email"), "visitor@example.com");
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(await canvas.findByText("Check your email")).toBeVisible();
    await expect(canvas.getByText("We sent a link to visitor@example.com")).toBeVisible();
    await expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      email: "visitor@example.com",
      returnTo: "/en/area/111968/dataset/fire-hydrants",
    });
  },
};

export const SendFailed: Story = {
  beforeEach: stubFetch(500),
  play: async ({ canvas, userEvent }) => {
    await userEvent.clear(canvas.getByPlaceholderText("Email"));
    await userEvent.type(canvas.getByPlaceholderText("Email"), "visitor@example.com");
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Try again."
    );
  },
};

export const RateLimited: Story = {
  beforeEach: stubFetch(429),
  play: async ({ canvas, userEvent }) => {
    await userEvent.clear(canvas.getByPlaceholderText("Email"));
    await userEvent.type(canvas.getByPlaceholderText("Email"), "visitor@example.com");
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Too many sign-in requests for this email. Try again later."
    );
  },
};

export const RightToLeftRateLimited: Story = {
  globals: { locale: "ar" },
  args: {
    title: "صنابير الإطفاء في سان فرانسيسكو",
    description: null,
    areaName: "سان فرانسيسكو",
    returnTo: "/ar/area/111968/dataset/fire-hydrants",
  },
  beforeEach: stubFetch(429),
  play: async ({ canvas, userEvent }) => {
    await expect(document.documentElement.dir).toBe("rtl");
    await expect(canvas.getByRole("heading", { level: 2, name: "سجّل الدخول لعرض الخريطة" })).toBeVisible();
    await userEvent.clear(canvas.getByPlaceholderText("البريد الإلكتروني"));
    await userEvent.type(canvas.getByPlaceholderText("البريد الإلكتروني"), "visitor@example.com");
    await userEvent.click(canvas.getByRole("button", { name: "متابعة" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "طلبات تسجيل دخول كثيرة جدًا لهذا البريد الإلكتروني. حاول مرة أخرى لاحقًا."
    );
  },
};

export const RightToLeftSent: Story = {
  ...RightToLeftRateLimited,
  beforeEach: stubFetch(200),
  play: async ({ canvas, userEvent }) => {
    await userEvent.clear(canvas.getByPlaceholderText("البريد الإلكتروني"));
    await userEvent.type(canvas.getByPlaceholderText("البريد الإلكتروني"), "visitor@example.com");
    await userEvent.click(canvas.getByRole("button", { name: "متابعة" }));
    await expect(await canvas.findByText("تحقق من بريدك الإلكتروني")).toBeVisible();
  },
};
