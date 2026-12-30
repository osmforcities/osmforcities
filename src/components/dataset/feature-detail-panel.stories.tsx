import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { FeatureDetailPanel } from "./feature-detail-panel";
import type { Feature } from "geojson";

const bicycleParkingFeature: Feature = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [-46.63, -23.55] },
  properties: {
    id: "node/123456",
    name: "Bicycle Parking Central",
    bicycle_parking: "stands",
    capacity: "12",
    covered: "yes",
    access: "yes",
    _ts: 1718447400,
  },
};

const TILE_TS = 1781524800;

// Selection copies "@id" onto "id"
const tileFeature: Feature = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [4.9, 52.37] },
  properties: {
    id: "node/1",
    "@id": "node/1",
    amenity: "bench",
    _ts: TILE_TS,
  },
};

const memberNodeFeature: Feature = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [4.9, 52.37] },
  properties: { id: "node/2", "@id": "node/2", _ts: 0 },
};

const noNameFeature: Feature = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [-46.63, -23.55] },
  properties: {
    id: "node/789012",
    bicycle_parking: "wall_loops",
    capacity: "6",
    _ts: 1718447400,
  },
};

const noOsmIdFeature: Feature = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [-46.63, -23.55] },
  properties: {
    name: "Some Feature",
    bicycle_parking: "stands",
    _ts: 1718447400,
  },
};

const meta: Meta<typeof FeatureDetailPanel> = {
  title: "Dataset/FeatureDetailPanel",
  component: FeatureDetailPanel,
  args: { areaId: 111968, templateId: "bicycle-parking", tagSet: "full" },
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    feature: bicycleParkingFeature,
    onBack: fn(),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Bicycle Parking Central" })
    ).toBeInTheDocument();
    await expect(canvas.getAllByText("bicycle_parking").length).toBeGreaterThan(0);
    await expect(
      canvas.getByRole("link", { name: /Open in OpenStreetMap/i })
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: /Back/i })
    ).toBeInTheDocument();
    await expect(canvas.getByText("Last edited Jun 15, 2024")).toBeInTheDocument();
  },
};

export const NoName: Story = {
  args: {
    feature: noNameFeature,
    onBack: fn(),
  },
  play: async ({ canvas }) => {
    // No name tag — fallback heading shows capitalized OSM type and ID
    await expect(canvas.getByRole("heading", { name: "Node 789012" })).toBeInTheDocument();
    await expect(canvas.getByText("wall_loops")).toBeInTheDocument();
  },
};

export const FromTile: Story = {
  args: {
    feature: tileFeature,
    onBack: fn(),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Last edited Jun 15, 2026")
    ).toBeInTheDocument();
    await expect(canvas.getByText("bench")).toBeInTheDocument();
    await expect(canvas.queryByText(/Zoom in/i)).not.toBeInTheDocument();
    await expect(canvas.getByRole("status")).toBeEmptyDOMElement();
  },
};

export const LoadingAllTags: Story = {
  args: {
    feature: tileFeature,
    tagSet: "loading",
    onBack: fn(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Loading all tags..."
    );
    await expect(canvas.getAllByRole("row")).toHaveLength(6);
    await expect(canvas.queryByText("bench")).not.toBeInTheDocument();
  },
};

export const DrawnTagsOnly: Story = {
  args: {
    feature: tileFeature,
    tagSet: "drawn",
    onBack: fn(),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Zoom in and select it again to see all tags.")
    ).toBeInTheDocument();
    await expect(canvas.getByRole("status")).toBeEmptyDOMElement();
  },
};

export const MemberNode: Story = {
  args: {
    feature: memberNodeFeature,
    onBack: fn(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/Last edited/i)).not.toBeInTheDocument();
  },
};

export const NoOsmId: Story = {
  args: {
    feature: noOsmIdFeature,
    onBack: fn(),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("link", { name: /Open in OpenStreetMap/i })
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("heading", { name: "Some Feature" })
    ).toBeInTheDocument();
  },
};

export const OnBackClick: Story = {
  args: {
    feature: bicycleParkingFeature,
    onBack: fn(),
  },
  play: async ({ canvas, args, userEvent }) => {
    const backButton = canvas.getByRole("button", { name: /Back/i });
    await userEvent.click(backButton);
    await expect(args.onBack).toHaveBeenCalled();
  },
};

const clickWithoutLeaving = async (link: HTMLElement, click: (link: HTMLElement) => Promise<void>) => {
  const wasCancelled = fn((event: MouseEvent) => {
    const cancelled = event.defaultPrevented;
    event.preventDefault();
    return cancelled;
  });
  window.addEventListener("click", wasCancelled, { once: true });
  await click(link);
  expect(wasCancelled).toHaveReturnedWith(false);
};

const track = fn();

export const OpenInOsmClick: Story = {
  args: {
    feature: bicycleParkingFeature,
    onBack: fn(),
  },
  beforeEach: () => {
    window.umami = { track };
    return () => {
      delete window.umami;
    };
  },
  play: async ({ canvas, userEvent }) => {
    const link = canvas.getByRole("link", { name: /Open in OpenStreetMap/i });
    await expect(link).toHaveAttribute("target", "_blank");
    await clickWithoutLeaving(link, userEvent.click);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track.mock.calls[0][0]({ url: "/page" })).toEqual({
      name: "feature_osm_open",
      url: "/page",
      data: { areaId: "111968", templateId: "bicycle-parking" },
    });
  },
};

export const OpenInOsmClickWithoutUmami: Story = {
  args: {
    feature: bicycleParkingFeature,
    onBack: fn(),
  },
  play: async ({ canvas, userEvent }) => {
    expect(window.umami).toBeUndefined();
    const link = canvas.getByRole("link", { name: /Open in OpenStreetMap/i });
    await expect(link).toHaveAttribute("target", "_blank");
    await clickWithoutLeaving(link, userEvent.click);
  },
};

export const RightToLeft: Story = {
  globals: { locale: "ar" },
  parameters: { a11y: { test: "error" } },
  args: {
    feature: bicycleParkingFeature,
    onBack: fn(),
  },
  play: async ({ canvas, userEvent }) => {
    await expect(document.documentElement.dir).toBe("rtl");
    const key = canvas.getByRole("rowheader", { name: "capacity" });
    const value = canvas.getByRole("gridcell", { name: "12" });
    await expect(key.getBoundingClientRect().left).toBeGreaterThan(value.getBoundingClientRect().left);

    await userEvent.click(key);
    await userEvent.keyboard("{ArrowLeft}");
    await expect(value).toHaveFocus();
  },
};
