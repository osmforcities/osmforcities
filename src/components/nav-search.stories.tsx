import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import NavSearch from "./nav-search";
import { toAreaSearchResult, type AreaSearchResult } from "@/lib/area-search";
import { NominatimSearchResponseSchema } from "@/schemas/nominatim";
import parisRaw from "@/lib/__tests__/fixtures/nominatim-search-paris.json";

const meta = {
  title: "Navigation/NavSearch",
  component: NavSearch,
  parameters: { a11y: { test: "error" } },
  decorators: [
    (Story) => (
      <div className="relative flex h-16 items-center justify-end">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NavSearch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens on press; Escape and x both collapse it and return focus to the button. */
export const OpenAndClose: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Search areas" }));
    await expect(canvas.getByRole("combobox", { name: "Search areas" })).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    await expect(canvas.getByRole("button", { name: "Search areas" })).toHaveFocus();

    await userEvent.click(canvas.getByRole("button", { name: "Search areas" }));
    await userEvent.click(canvas.getByRole("button", { name: "Clear search" }));
    await expect(canvas.getByRole("button", { name: "Search areas" })).toHaveFocus();
  },
};

/** A failed request says so, without the "pick an area first" hint meant for no matches. */
export const SearchFailed: Story = {
  beforeEach: () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
    return () => {
      globalThis.fetch = realFetch;
    };
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Search areas" }));
    await userEvent.keyboard("paris");
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByText("Search failed, please try again.", { selector: "p" }, { timeout: 8000 })
    ).toBeVisible();
    await expect(body.queryByText("Pick an area first, then search its datasets.")).toBeNull();
  },
};

const parisResults = [
  toAreaSearchResult(NominatimSearchResponseSchema.parse(parisRaw)[0]),
];

type AreaSearchStub = {
  cached: AreaSearchResult[] | null;
  busyOnce?: boolean;
  failSearchOnce?: boolean;
};

let requests: URL[] = [];

function stubAreaSearch({ cached, busyOnce = false, failSearchOnce = false }: AreaSearchStub) {
  return () => {
    const realFetch = globalThis.fetch;
    let busy = busyOnce;
    let failSearch = failSearchOnce;
    let stored = cached;
    requests = [];
    globalThis.fetch = async (input) => {
      const url = new URL(String(input), window.location.href);
      requests.push(url);
      if (busy) {
        busy = false;
        return new Response(null, { status: 429, headers: { "Retry-After": "1" } });
      }
      if (url.searchParams.get("cached") === "1") {
        return new Response(JSON.stringify({ results: stored }));
      }
      if (failSearch) {
        failSearch = false;
        return new Response(null, { status: 502 });
      }
      stored = parisResults;
      return new Response(JSON.stringify({ results: parisResults }));
    };
    return () => {
      globalThis.fetch = realFetch;
    };
  };
}

const isCacheOnly = (url: URL) => url.searchParams.get("cached") === "1";

/** A term searched before shows its results while typing, with no full search. */
export const TypingServedFromCache: Story = {
  beforeEach: stubAreaSearch({ cached: parisResults }),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Search areas" }));
    await userEvent.keyboard("paris");
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByRole("option", { name: /Paris/ }, { timeout: 8000 })
    ).toBeVisible();
    await expect(requests.every(isCacheOnly)).toBe(true);
  },
};

/** A term not searched yet offers a search. Enter runs it. */
export const TypingNotCachedThenEnter: Story = {
  beforeEach: stubAreaSearch({ cached: null }),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Search areas" }));
    await userEvent.keyboard("paris");
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByRole("option", { name: 'Search for "paris"' }, { timeout: 8000 })
    ).toBeVisible();
    await expect(requests.every(isCacheOnly)).toBe(true);

    await userEvent.keyboard("{Enter}");
    await expect(
      await body.findByRole("option", { name: /Paris/ }, { timeout: 8000 })
    ).toBeVisible();
    await expect(isCacheOnly(requests.at(-1)!)).toBe(false);
    await expect(canvas.getByRole("combobox")).toHaveValue("paris");
  },
};

/** Picking the search row runs the search too. */
export const ClickSearchRow: Story = {
  beforeEach: stubAreaSearch({ cached: null }),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Search areas" }));
    await userEvent.keyboard("paris");
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole("option", { name: 'Search for "paris"' }, { timeout: 8000 })
    );
    await expect(
      await body.findByRole("option", { name: /Paris/ }, { timeout: 8000 })
    ).toBeVisible();
    await expect(canvas.getByRole("combobox")).toHaveValue("paris");
  },
};

/** Typing again after a search reads the cache, which now holds the term. */
export const RetypingAfterSearchReadsCache: Story = {
  beforeEach: stubAreaSearch({ cached: null }),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Search areas" }));
    await userEvent.keyboard("paris");
    const body = within(canvasElement.ownerDocument.body);
    await body.findByRole("option", { name: 'Search for "paris"' }, { timeout: 8000 });
    await userEvent.keyboard("{Enter}");
    await body.findByRole("option", { name: /Paris/ }, { timeout: 8000 });

    await userEvent.keyboard("{Backspace}s");
    await expect(
      await body.findByRole("option", { name: /Paris/ }, { timeout: 8000 })
    ).toBeVisible();
    await expect(body.queryByRole("option", { name: 'Search for "paris"' })).toBeNull();
    await expect(requests.filter((url) => !isCacheOnly(url))).toHaveLength(1);
  },
};

/** A busy search waits for the server's Retry-After and tries once more. */
export const BusyRetriesOnce: Story = {
  beforeEach: stubAreaSearch({ cached: null, busyOnce: true }),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Search areas" }));
    await userEvent.keyboard("paris");
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByRole("option", { name: 'Search for "paris"' }, { timeout: 8000 })
    ).toBeVisible();
    await expect(requests).toHaveLength(2);
  },
};

/** Enter on the same term runs a failed search again. */
export const EnterRetriesFailedSearch: Story = {
  beforeEach: stubAreaSearch({ cached: null, failSearchOnce: true }),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Search areas" }));
    await userEvent.keyboard("paris");
    const body = within(canvasElement.ownerDocument.body);
    await body.findByRole("option", { name: 'Search for "paris"' }, { timeout: 8000 });
    await userEvent.keyboard("{Enter}");
    await body.findByText("Search failed, please try again.", { selector: "p" }, { timeout: 8000 });

    await userEvent.keyboard("{Enter}");
    await expect(
      await body.findByRole("option", { name: /Paris/ }, { timeout: 8000 })
    ).toBeVisible();
  },
};
