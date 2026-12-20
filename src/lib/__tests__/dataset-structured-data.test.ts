import { describe, it, expect } from "vitest";
import type { Dataset } from "@/schemas/dataset";
import { datasetStructuredData } from "../dataset-structured-data";

const dataset = {
  id: "ds-1",
  cityName: "Amsterdam",
  isActive: true,
  lastChecked: new Date("2026-12-01T10:00:00Z"),
  hasGeojson: true,
  dataCount: 12345,
  stats: { mostRecentElement: new Date("2026-11-20T08:30:00Z") },
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  bbox: null,
  template: { id: "bicycle-parking", name: "Bicycle parking", category: null, description: null },
  user: null,
  area: {
    id: 271110,
    name: "Amsterdam",
    countryCode: "NL",
    bounds: "52.278,4.728,52.431,5.079",
  },
} as Dataset;

const input = {
  dataset,
  name: "Bicycle parking in Amsterdam",
  description: "Racks, stands and shelters for parking bicycles",
  url: "https://osmforcities.org/en/area/271110/dataset/bicycle-parking",
  locale: "en",
  areaName: "Amsterdam",
};

describe("datasetStructuredData", () => {
  it("describes the dataset from its stored fields", () => {
    expect(datasetStructuredData(input)).toEqual({
      "@context": "https://schema.org",
      "@type": "Dataset",
      name: "Bicycle parking in Amsterdam",
      description: "Racks, stands and shelters for parking bicycles",
      url: "https://osmforcities.org/en/area/271110/dataset/bicycle-parking",
      inLanguage: "en",
      license: "https://opendatacommons.org/licenses/odbl/1-0/",
      isBasedOn: {
        "@type": "Dataset",
        name: "OpenStreetMap",
        url: "https://www.openstreetmap.org/",
      },
      spatialCoverage: {
        "@type": "Place",
        name: "Amsterdam",
        geo: { "@type": "GeoShape", box: "52.278 4.728 52.431 5.079" },
      },
      dateModified: "2026-11-20T08:30:00.000Z",
      size: { "@type": "QuantitativeValue", value: 12345, unitText: "features" },
    });
  });

  it("falls back to the last check without a newest edit", () => {
    const block = datasetStructuredData({
      ...input,
      dataset: { ...dataset, stats: null },
    });
    expect(block.dateModified).toBe("2026-12-01T10:00:00.000Z");
  });

  it("names the dataset when the template has no description", () => {
    expect(datasetStructuredData({ ...input, description: null }).description).toBe(
      "Bicycle parking in Amsterdam"
    );
  });

  it("leaves out the box when the Area has no stored bounds", () => {
    const block = datasetStructuredData({
      ...input,
      dataset: { ...dataset, area: { ...dataset.area, bounds: null } },
    });
    expect(block.spatialCoverage).toEqual({ "@type": "Place", name: "Amsterdam" });
  });
});
