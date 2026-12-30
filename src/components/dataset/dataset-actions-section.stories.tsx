import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, waitFor } from "storybook/test";
import type { Dataset } from "@/schemas/dataset";
import { DatasetActionsSection } from "./dataset-actions-section";

const dataset: Dataset = {
  id: "ds-1",
  cityName: "Berlin",
  isActive: true,
  lastChecked: new Date("2026-10-05T10:00:00Z"),
  tilesState: "done",
  dataCount: 120,
  stats: null,
  createdAt: new Date("2026-09-01T10:00:00Z"),
  updatedAt: new Date("2026-10-05T10:00:00Z"),
  hasGeojson: false,
  bbox: null,
  template: {
    id: "tpl-1",
    name: "Schools",
    category: null,
    description: null,
  },
  user: null,
  area: {
    id: 1,
    name: "Berlin",
    countryCode: "DE",
    bounds: null,
  },
  canRefresh: true,
};

const stubFetch = (body: object, failures: Response[] = []) => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => failures.shift() ?? Response.json(body);
  return () => {
    globalThis.fetch = realFetch;
  };
};

const serverError = () =>
  Response.json({ error: "Internal server error" }, { status: 500 });

const meta: Meta<typeof DatasetActionsSection> = {
  title: "Dataset/DatasetActionsSection",
  component: DatasetActionsSection,
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const SyncEnabled: Story = {
  args: { dataset },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /Sync/ })).toBeEnabled();
  },
};

export const SyncQueuesRebuild: Story = {
  args: { dataset, onRefreshed: fn() },
  beforeEach: () => stubFetch({ success: true, tilesState: "pending" }),
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Sync/ }));
    await waitFor(() =>
      expect(canvas.getByText("Update queued")).toBeInTheDocument()
    );
    await expect(
      canvas.getByRole("button", { name: /Updating/ })
    ).toBeDisabled();
    await expect(args.onRefreshed).not.toHaveBeenCalled();
  },
};

export const SyncEmptyDataset: Story = {
  args: { dataset, onRefreshed: fn() },
  beforeEach: () => stubFetch({ success: true, tilesState: null }),
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Sync/ }));
    await waitFor(() => expect(args.onRefreshed).toHaveBeenCalledOnce());
    await expect(args.onRefreshed).toHaveBeenCalledWith(expect.any(Date));
    await expect(canvas.getByRole("button", { name: /Sync/ })).toBeEnabled();
    await expect(canvas.queryByText("Update queued")).not.toBeInTheDocument();
  },
};

export const SyncWhileBakePending: Story = {
  args: { dataset: { ...dataset, tilesState: "pending" } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: /Updating/ })
    ).toBeDisabled();
  },
};

/** The promise sits on the Follow label; once followed the button only says so until the pointer leaves. */
export const FollowThenPointerLeaveArmsUnfollow: Story = {
  args: { dataset },
  beforeEach: () => stubFetch({ success: true }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Follow dataset by email" })
    );
    const following = await canvas.findByRole("button", { name: "Following" });
    await expect(following).not.toHaveAttribute("data-unfollow-armed");

    await userEvent.unhover(following);
    await expect(following).toHaveAttribute("data-unfollow-armed");
  },
};

export const FollowingOffersUnfollowOnFocus: Story = {
  args: { dataset },
  beforeEach: () => stubFetch({ success: true }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Follow dataset by email" })
    );
    const following = await canvas.findByRole("button", { name: "Following" });
    await expect(canvas.getByTestId("unfollow-hint")).not.toBeVisible();

    await userEvent.tab();
    await expect(following).toHaveFocus();
    await expect(canvas.getByTestId("unfollow-hint")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Unfollow" })).toBe(following);
  },
};

export const FollowFailsThenSucceeds: Story = {
  args: { dataset },
  beforeEach: () => stubFetch({ success: true }, [serverError()]),
  play: async ({ canvas, userEvent }) => {
    const follow = canvas.getByRole("button", {
      name: "Follow dataset by email",
    });
    await userEvent.click(follow);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Could not follow this dataset. Try again."
    );
    await expect(follow).toBeEnabled();
    await expect(follow).toHaveTextContent("Follow dataset by email");

    await userEvent.click(follow);
    await canvas.findByRole("button", { name: "Following" });
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};

export const UnfollowFailsThenSucceeds: Story = {
  args: { dataset: { ...dataset, isSaved: true } },
  beforeEach: () => stubFetch({ success: true }, [serverError()]),
  play: async ({ canvas, userEvent }) => {
    const unfollow = canvas.getByTestId("dataset-unsave-button");
    await userEvent.click(unfollow);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Could not unfollow this dataset. Try again."
    );
    await expect(unfollow).toBeEnabled();
    await expect(canvas.getByTestId("dataset-unsave-button")).toBe(unfollow);

    await userEvent.click(unfollow);
    await canvas.findByRole("button", { name: "Follow dataset by email" });
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};

export const SyncFailsThenSucceeds: Story = {
  args: { dataset, onRefreshed: fn() },
  beforeEach: () =>
    stubFetch({ success: true, tilesState: null }, [serverError()]),
  play: async ({ canvas, args, userEvent }) => {
    const sync = canvas.getByRole("button", { name: /Sync/ });
    await userEvent.click(sync);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Could not sync this dataset. Try again."
    );
    await waitFor(() => expect(sync).toBeEnabled());
    await expect(args.onRefreshed).not.toHaveBeenCalled();

    await userEvent.click(sync);
    await waitFor(() => expect(args.onRefreshed).toHaveBeenCalledOnce());
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};

const RETURN_HREF =
  "/en/enter?returnTo=%2Fen%2Farea%2F62422%2Fdataset%2Fschools";

/** Signed out: Follow and Download keep their labels and lead to sign-in, then back here. */
export const SignedOut: Story = {
  args: {
    dataset: { ...dataset, hasGeojson: true, canSave: false, canRefresh: false },
  },
  parameters: {
    nextjs: { navigation: { pathname: "/en/area/62422/dataset/schools" } },
  },
  play: async ({ canvas }) => {
    const follow = canvas.getByRole("link", { name: "Follow dataset by email" });
    await expect(follow).toHaveAttribute("href", `${RETURN_HREF}&intent=follow`);
    await expect(follow).toHaveAttribute("title", "Sign in to follow by email");
    const download = canvas.getByRole("link", { name: "Download Data" });
    await expect(download).toHaveAttribute("href", `${RETURN_HREF}&intent=download`);
    await expect(download).toHaveAttribute("title", "Sign in to download");
    await expect(
      canvas.queryByRole("button", { name: /Follow|Download/ })
    ).not.toBeInTheDocument();
  },
};

/** Nothing to download: signed out, the button stays disabled as it does signed in. */
export const SignedOutWithoutDownload: Story = {
  args: { dataset: { ...dataset, canSave: false, canRefresh: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Download Data" })).toBeDisabled();
    await expect(
      canvas.queryByRole("link", { name: "Download Data" })
    ).not.toBeInTheDocument();
  },
};
