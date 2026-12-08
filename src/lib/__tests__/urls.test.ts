import { describe, it, expect } from "vitest";
import { getDatasetPath, getDatasetUrl, withEmailUtm } from "../urls";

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
