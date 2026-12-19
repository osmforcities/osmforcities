import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { NotifyWhenReadyButton } from "./notify-when-ready-button";

const meta = {
  title: "Dataset/NotifyWhenReadyButton",
  component: NotifyWhenReadyButton,
  parameters: { layout: "centered", a11y: { test: "error" } },
} satisfies Meta<typeof NotifyWhenReadyButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  args: { onSave: fn() },
};

/** One press, no undo — and the confirmation never shows the address. */
export const Saving: Story = {
  args: { onSave: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button"));
    await expect(args.onSave).toHaveBeenCalled();
    await expect(
      await canvas.findByText("You'll get an email when the map is ready.")
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};

/** Asked for on an earlier visit, so the page opens already confirmed. */
export const AlreadySaved: Story = {
  args: { saved: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      /You'll get an email when the map is ready/
    );
  },
};

/** Saved without the email (from the dataset page), so no email is promised. */
export const SavedWithoutEmail: Story = {
  args: { saved: true, notify: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(/^Following$/);
  },
};

/** Unsaving frees the save slot and cancels the email, so the offer returns. */
export const SavedThenUnsave: Story = {
  args: { saved: true, onSave: fn(), onUnsave: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Unfollow" }));
    await expect(args.onUnsave).toHaveBeenCalled();
    await expect(
      await canvas.findByRole("button", {
        name: /Follow it and get an email when it's ready/,
      })
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("status")).not.toBeInTheDocument();
  },
};

/** A failed unfollow keeps the confirmation so Unfollow can be pressed again. */
export const UnsaveFails: Story = {
  args: {
    saved: true,
    onUnsave: fn(() => {
      throw new Error("network");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Unfollow" }));
    await expect(canvas.getByRole("status")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Unfollow" })).toBeEnabled();
  },
};

/** A too-large dataset may never bake, so the offer says "if". */
export const IfAvailable: Story = {
  args: { offer: "available", onSave: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", {
        name: /Follow it and get an email if it becomes available/,
      })
    ).toBeInTheDocument();
  },
};

/** On a phone the long offer wraps centred, and its first line stays beside the icon. */
export const IfAvailableOnPhone: Story = {
  args: { offer: "available", onSave: fn() },
  decorators: [
    (Story) => (
      <div style={{ width: 335 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button");
    const icon = button.querySelector("svg")!;
    const text = document.createRange();
    text.selectNodeContents(icon.nextSibling!);
    const [firstLine, secondLine] = Array.from(text.getClientRects());

    await expect(secondLine).toBeDefined();
    const gap = firstLine.left - icon.getBoundingClientRect().right;
    await expect(gap).toBeLessThanOrEqual(8);
    const box = button.getBoundingClientRect();
    const offCentre = secondLine.left - box.left - (box.right - secondLine.right);
    await expect(Math.abs(offCentre)).toBeLessThanOrEqual(2);
  },
};

/** An empty dataset may stay empty forever, so this offer says "if" too. */
export const IfMapped: Story = {
  args: { offer: "mapped", onSave: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: /Follow it and get an email if it gets mapped/ })
    ).toBeInTheDocument();
  },
};

/** Before the dataset exists the offer shows but cannot be pressed yet. */
export const BeforeDatasetExists: Story = {
  args: { disabled: true, onSave: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: /Follow it and get an email when it's ready/ })
    ).toBeDisabled();
  },
};

/** A failed request leaves the button pressable rather than stranding it. */
export const SaveFails: Story = {
  args: {
    onSave: fn(() => {
      throw new Error("no backend yet");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await expect(canvas.getByRole("button")).toBeEnabled();
  },
};

/** Signed out, the offer stays and leads to sign-in, then back to the same dataset. */
export const SignedOut: Story = {
  args: { signedOut: true, offer: "available" },
  parameters: {
    nextjs: { navigation: { pathname: "/en/area/1543125/dataset/buildings" } },
  },
  play: async ({ canvas }) => {
    const offer = canvas.getByRole("link", {
      name: /Follow it and get an email if it becomes available/,
    });
    await expect(offer).toHaveAttribute(
      "href",
      "/en/enter?returnTo=%2Fen%2Farea%2F1543125%2Fdataset%2Fbuildings"
    );
    await expect(offer).toHaveAttribute("title", "Sign in to follow");
  },
};
