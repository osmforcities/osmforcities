import { useState, type ComponentProps } from "react";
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

type HumanCheckOutcome = "passes" | "fails" | "pending";

const pendingWidget: { answer?: (token: string) => void; removed: string[] } = { removed: [] };

const stubTurnstile = (outcome: HumanCheckOutcome) => {
  pendingWidget.answer = undefined;
  pendingWidget.removed = [];
  window.turnstile = {
    render: (_container, options) => {
      if (outcome === "pending") pendingWidget.answer = options.callback;
      else
        queueMicrotask(() =>
          outcome === "passes" ? options.callback("token-1") : options["error-callback"]()
        );
      return "widget-1";
    },
    remove: (widgetId) => {
      pendingWidget.removed.push(widgetId);
    },
  };
  return () => {
    delete window.turnstile;
  };
};

const stubCreate = (outcome: HumanCheckOutcome, answer: () => Promise<Response>) => {
  const restoreTurnstile = stubTurnstile(outcome);
  const restoreFetch = stubFetch(answer);
  return () => {
    restoreTurnstile();
    restoreFetch();
  };
};

const meta = {
  title: "Dataset/SignedOutDatasetCreate",
  component: SignedOutDatasetCreate,
  parameters: { layout: "padded" },
  args: {
    areaId: 111968,
    templateId: "fire-hydrants",
    humanCheckSiteKey: "site-key",
    waitPage: <div data-testid="dataset-counting-page" />,
    signInPage: <div data-testid="dataset-sign-in-page" />,
  },
} satisfies Meta<typeof SignedOutDatasetCreate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Created: Story = {
  beforeEach: () => stubCreate("passes", async () => Response.json({ id: "ds-1" })),
  play: async ({ canvas }) => {
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toEqual({
      url: "/api/datasets",
      body: { areaId: 111968, templateId: "fire-hydrants", token: "token-1" },
    });
    await expect(canvas.getByTestId("dataset-counting-page")).toBeInTheDocument();
    expect(canvas.queryByTestId("dataset-sign-in-page")).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(requests).toHaveLength(1);
  },
};

function LeavableCreate(props: ComponentProps<typeof SignedOutDatasetCreate>) {
  const [left, setLeft] = useState(false);
  if (left) return <p>{"Another page"}</p>;
  return (
    <>
      <button onClick={() => setLeft(true)}>{"Leave"}</button>
      <SignedOutDatasetCreate {...props} />
    </>
  );
}

export const LeftBeforeHumanCheckAnswers: Story = {
  beforeEach: () => stubCreate("pending", async () => Response.json({ id: "ds-1" })),
  render: (args) => <LeavableCreate {...args} />,
  play: async ({ canvas, userEvent }) => {
    await waitFor(() => expect(pendingWidget.answer).toBeDefined());
    await userEvent.click(canvas.getByRole("button", { name: "Leave" }));
    await expect(canvas.getByText("Another page")).toBeInTheDocument();
    expect(pendingWidget.removed).toEqual(["widget-1"]);
    pendingWidget.answer!("token-1");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(requests).toEqual([]);
  },
};

export const CreationBudgetUsedUp: Story = {
  beforeEach: () =>
    stubCreate("passes", async () =>
      Response.json({ error: "creation_budget_used_up" }, { status: 429 })
    ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("dataset-sign-in-page")).toBeInTheDocument();
    expect(canvas.queryByTestId("dataset-counting-page")).toBeNull();
  },
};

export const RequestFailed: Story = {
  beforeEach: () =>
    stubCreate("passes", async () => {
      throw new TypeError("Failed to fetch");
    }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("dataset-sign-in-page")).toBeInTheDocument();
  },
};

const trackedEvents: unknown[] = [];

export const HumanCheckFailed: Story = {
  beforeEach: () => {
    trackedEvents.length = 0;
    window.umami = {
      track: (eventOrFn) => {
        trackedEvents.push(typeof eventOrFn === "function" ? eventOrFn({}) : eventOrFn);
      },
    };
    const restore = stubCreate("fails", async () => Response.json({ id: "ds-1" }));
    return () => {
      restore();
      delete window.umami;
    };
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("dataset-sign-in-page")).toBeInTheDocument();
    expect(requests).toEqual([]);
    await waitFor(() =>
      expect(trackedEvents).toEqual([
        {
          name: "anon_create_unverified",
          url: "/datasets/create/unverified",
          data: { inBrowser: true },
        },
      ])
    );
  },
};

export const HumanCheckRefusedByServer: Story = {
  beforeEach: () =>
    stubCreate("passes", async () =>
      Response.json({ error: "human_check_failed" }, { status: 403 })
    ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId("dataset-sign-in-page")).toBeInTheDocument();
  },
};
