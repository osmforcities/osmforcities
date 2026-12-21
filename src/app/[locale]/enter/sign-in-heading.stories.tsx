import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { SignInHeading } from "./sign-in-heading";

const meta = {
  title: "Pages/Enter/SignInHeading",
  component: SignInHeading,
  parameters: { layout: "centered", a11y: { test: "error" } },
  decorators: [
    (Story) => (
      <div className="w-96">
        <Story />
      </div>
    ),
  ],
  args: { purpose: null },
} satisfies Meta<typeof SignInHeading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Generic: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Sign In");
    await expect(canvas.queryByRole("paragraph")).not.toBeInTheDocument();
  },
};

export const Follow: Story = {
  args: { purpose: { intent: "follow", dataset: "Bicycle parking", area: "Amsterdam" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Sign in to follow Bicycle parking in Amsterdam"
    );
    await expect(
      canvas.getByText("Following sends you an email when it changes, or when it's ready.")
    ).toBeVisible();
  },
};

export const Download: Story = {
  args: { purpose: { intent: "download", dataset: "Bicycle parking", area: "Amsterdam" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Sign in to download Bicycle parking in Amsterdam"
    );
    await expect(canvas.queryByRole("paragraph")).not.toBeInTheDocument();
  },
};

export const Area: Story = {
  args: { purpose: { area: "Amsterdam" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Sign in to see Amsterdam"
    );
  },
};

export const RightToLeftFollow: Story = {
  globals: { locale: "ar" },
  args: { purpose: { intent: "follow", dataset: "مواقف الدراجات", area: "أمستردام" } },
  play: async ({ canvas }) => {
    await expect(document.documentElement.dir).toBe("rtl");
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "سجّل الدخول لمتابعة مواقف الدراجات في أمستردام"
    );
    await expect(
      canvas.getByText("عند المتابعة، تصلك رسالة بالبريد الإلكتروني عندما تتغير أو عندما تجهز.")
    ).toBeVisible();
  },
};
