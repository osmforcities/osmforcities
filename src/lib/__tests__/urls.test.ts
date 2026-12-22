import { afterEach, describe, it, expect, vi } from "vitest";
import { getDatasetPath, getDatasetUrl, siteUrl, withEmailUtm } from "../urls";

describe("siteUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    [undefined, "https://osmforcities.org"],
    ["", "https://osmforcities.org"],
    ["http://localhost:3001", "http://localhost:3001"],
    ["http://localhost:3001/", "http://localhost:3001"],
    ["http://localhost:3001//", "http://localhost:3001"],
  ])("NEXT_PUBLIC_APP_URL %j gives %s", (configured, expected) => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", configured);
    expect(siteUrl()).toBe(expected);
  });
});

describe("withEmailUtm", () => {
  it("tags the URL with the email source, medium and campaign", () => {
    expect(withEmailUtm("https://osmforcities.com/en/dashboard", "report")).toBe(
      "https://osmforcities.com/en/dashboard?utm_source=email&utm_medium=email&utm_campaign=report"
    );
  });

  it("keeps an existing query string and fragment", () => {
    expect(withEmailUtm("https://osmforcities.com/en/dashboard?tab=saved#list", "map_ready")).toBe(
      "https://osmforcities.com/en/dashboard?tab=saved&utm_source=email&utm_medium=email&utm_campaign=map_ready#list"
    );
  });
});

describe("getDatasetPath", () => {
  it("builds the area/template dataset path", () => {
    expect(getDatasetPath({ locale: "en", areaId: 12345, templateId: "schools" })).toBe(
      "/en/area/12345/dataset/schools"
    );
  });
});

describe("getDatasetUrl", () => {
  it("prefixes the path with the base URL", () => {
    expect(
      getDatasetUrl("https://osmforcities.com", {
        locale: "en",
        areaId: 12345,
        templateId: "schools",
      })
    ).toBe("https://osmforcities.com/en/area/12345/dataset/schools");
  });

  it("strips a trailing slash from the base URL", () => {
    expect(
      getDatasetUrl("https://osmforcities.com/", {
        locale: "en",
        areaId: 12345,
        templateId: "schools",
      })
    ).toBe("https://osmforcities.com/en/area/12345/dataset/schools");
  });
});
