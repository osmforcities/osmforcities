import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { createTranslator } from "next-intl";
import { AVAILABLE_LOCALES } from "@/i18n/constants";
import { loadCatalog } from "../template-catalog";

const catalog = loadCatalog();
const queryOf = (id: string) => catalog.templates.find((t) => t.id === id)?.overpassQuery;

describe("templates.yml and templates.i18n.yml", () => {
  it("load with no errors", () => {
    expect(catalog.errors).toEqual([]);
  });

  // Limit: https://developers.google.com/search/docs/appearance/structured-data/dataset
  it.each(AVAILABLE_LOCALES)("give every Dataset page a description Google accepts, in %s", (locale) => {
    const t = createTranslator({
      locale,
      messages: JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")),
      namespace: "DatasetPage",
    });
    const tooShort = catalog.templates.filter(({ name, description }) => {
      const text = t("metaDescription", {
        dataset: name[locale],
        area: "X",
        description: description[locale],
      });
      return text.length < 50;
    });
    expect(tooShort.map(({ id }) => id)).toEqual([]);
  });

  it("match roads with a sidewalk, never roads mapped without one", () => {
    const query = queryOf("sidewalks");
    expect(query).toContain('way["sidewalk"="both"]');
    expect(query).toContain('way["sidewalk:right"="separate"]');
    expect(query).not.toMatch(/"sidewalk(:\w+)?"\]/);
    expect(query).not.toMatch(/"sidewalk(:\w+)?"="(no|none)"/);
  });

  it("match every car-free way type in car-free-paths", () => {
    for (const wayType of ["footway", "path", "cycleway", "pedestrian", "steps", "bridleway"]) {
      expect(queryOf("car-free-paths")).toContain(`way["highway"="${wayType}"]`);
    }
  });

  it("keep living streets and tracks out of car-free-paths", () => {
    expect(queryOf("car-free-paths")).not.toMatch(/"highway"="(living_street|track)"/);
  });

  it("include pedestrian streets in footways, cycleways stay out", () => {
    const query = queryOf("footways");
    expect(query).toContain('way["highway"="pedestrian"]');
    expect(query).not.toContain('"highway"="cycleway"');
  });
});
