import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";
import { SignedOutDatasetCreate } from "./signed-out-dataset-create";

const requests: { url: string; body: unknown }[] = [];

const stubFetch = (answer: () => Promise<Response>) => {
  const realFetch = globalThis.fetch;
  requests.length = 0;
  globalThis.fetch = async (input, init) => {
    requests.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return answer();
  };
  return () => {
    globalThis.fetch = realFetch;
  };
};

const meta = {
  title: "Dataset/SignedOutDatasetCreate",
  component: SignedOutDatasetCreate,
  parameters: { layout: "padded" },
  args: {
    areaId: 111968,
    templateId: "fire-hydrants",
    waitPage: <div data-testid="dataset-counting-page" />,
    signInPage: <div data-testid="dataset-sign-in-page" />,
  },
} satisfies Meta<typeof SignedOutDatasetCreate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Created: Story = {
  beforeEach: () => stubFetch(async () => Response.json({ id: "ds-1" })),
  play: async ({ canvas }) => {
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toEqual({
      url: "/api/datasets",
      body: { areaId: 111968, templateId: "fire-hydrants" },
    });
    await expect(canvas.getByTestId("dataset-counting-page")).toBeInTheDocument();
    expect(canvas.queryByTestId("dataset-sign-in-page")).toBeNull();
  },
};

export const CreationBudgetUsedUp: Story = {
  beforeEach: () =>
    stubFetch(async () => Response.json({ error: "creation_budget_used_up" }, { status: 429 })),
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("dataset-sign-in-page")).toBeInTheDocument();
    expect(canvas.queryByTestId("dataset-counting-page")).toBeNull();
  },
};

export const RequestFailed: Story = {
  beforeEach: () =>
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("dataset-sign-in-page")).toBeInTheDocument();
  },
};
