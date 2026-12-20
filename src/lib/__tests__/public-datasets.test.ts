import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { ScreenRow } from "../dataset-screen";
import { createsDatasetSignedOut, isNoIndexDataset, showsDatasetSignedOut } from "../public-datasets";

beforeEach(() => {
  vi.stubEnv("TILER_URL", "http://127.0.0.1:8099");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const FLAG_ON: [string, string] = ["on", "true"];
const FLAG_OFF_STATES: [string, string | undefined][] = [
  ["off", "false"],
  ["unset", undefined],
];
const FLAG_STATES = [FLAG_ON, ...FLAG_OFF_STATES];

const notFeatured = { isFeatured: false };
const featured = { isFeatured: true };

describe("showsDatasetSignedOut", () => {
  it.each(FLAG_STATES)("flag %s: a Dataset that does not exist shows the sign-in page", (_, flag) => {
    vi.stubEnv("PUBLIC_DATASETS", flag);
    expect(showsDatasetSignedOut(null)).toBe(false);
  });

  it.each(FLAG_STATES)("flag %s: a featured Dataset shows its page", (_, flag) => {
    vi.stubEnv("PUBLIC_DATASETS", flag);
    expect(showsDatasetSignedOut(featured)).toBe(true);
  });

  it("flag on: an existing Dataset that is not featured shows its page", () => {
    vi.stubEnv("PUBLIC_DATASETS", FLAG_ON[1]);
    expect(showsDatasetSignedOut(notFeatured)).toBe(true);
  });

  it.each(FLAG_OFF_STATES)("flag %s: an existing Dataset that is not featured shows the sign-in page", (_, flag) => {
    vi.stubEnv("PUBLIC_DATASETS", flag);
    expect(showsDatasetSignedOut(notFeatured)).toBe(false);
  });
});

const row: ScreenRow = {
  tilesState: "done",
  tilesServedJobId: "ds-1-3",
  tilesError: null,
  dataCount: 12,
  consecutiveFailures: 0,
};
const empty: ScreenRow = { ...row, dataCount: 0 };
const counting: ScreenRow = { ...row, tilesState: "counting", tilesServedJobId: null, dataCount: 0 };

describe("isNoIndexDataset", () => {
  it("flag on: a Dataset known to have zero features is noindex", () => {
    vi.stubEnv("PUBLIC_DATASETS", "true");
    expect(isNoIndexDataset(empty)).toBe(true);
  });

  it.each([
    ["with features", row],
    ["still counting", counting],
    ["that does not exist", null],
  ])("flag on: a Dataset %s is indexable", (_, dataset) => {
    vi.stubEnv("PUBLIC_DATASETS", "true");
    expect(isNoIndexDataset(dataset)).toBe(false);
  });

  it.each(FLAG_OFF_STATES)("flag %s: an empty Dataset is indexable", (_, flag) => {
    vi.stubEnv("PUBLIC_DATASETS", flag);
    expect(isNoIndexDataset(empty)).toBe(false);
  });
});

describe("createsDatasetSignedOut", () => {
  beforeEach(() => {
    vi.stubEnv("ANON_DATASET_CREATE_PER_HOUR", "5");
    vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
  });

  it.each([["TURNSTILE_SITE_KEY"], ["TURNSTILE_SECRET_KEY"]])(
    "flag on, %s unset: a Dataset that does not exist shows the sign-in page",
    (key) => {
      vi.stubEnv("PUBLIC_DATASETS", "true");
      vi.stubEnv(key, undefined);
      expect(createsDatasetSignedOut(null)).toBe(false);
    }
  );

  it.each([["zero", "0"], ["unset", undefined]])(
    "flag on, creation budget %s: a Dataset that does not exist shows the sign-in page",
    (_, budget) => {
      vi.stubEnv("PUBLIC_DATASETS", "true");
      vi.stubEnv("ANON_DATASET_CREATE_PER_HOUR", budget);
      expect(createsDatasetSignedOut(null)).toBe(false);
    }
  );

  it("flag on: a Dataset that does not exist is created from the browser", () => {
    vi.stubEnv("PUBLIC_DATASETS", "true");
    expect(createsDatasetSignedOut(null)).toBe(true);
  });

  it("flag on, no tiler: a Dataset that does not exist shows the sign-in page", () => {
    vi.stubEnv("PUBLIC_DATASETS", "true");
    vi.stubEnv("TILER_URL", undefined);
    expect(createsDatasetSignedOut(null)).toBe(false);
  });

  it("flag on: an existing Dataset is not created again", () => {
    vi.stubEnv("PUBLIC_DATASETS", "true");
    expect(createsDatasetSignedOut(notFeatured)).toBe(false);
  });

  it.each(FLAG_OFF_STATES)("flag %s: a Dataset that does not exist is not created", (_, flag) => {
    vi.stubEnv("PUBLIC_DATASETS", flag);
    expect(createsDatasetSignedOut(null)).toBe(false);
  });
});
