import { describe, it, expect } from "vitest";
import {
  extractOsmNames,
  localeToNameKeys,
  mergeAreaNames,
  resolveAreaName,
  resolveAreaTitleName,
  resolveDatasetAreaName,
  toStoredNames,
} from "@/lib/area-name";

describe("extractOsmNames", () => {
  it("pulls name:* tags into a locale-keyed map plus default", () => {
    expect(
      extractOsmNames({
        name: "東京都",
        "name:en": "Tokyo",
        "name:ja": "東京都",
        "name:pt": "Tóquio",
        population: "14000000",
      })
    ).toEqual({
      default: "東京都",
      en: "Tokyo",
      ja: "東京都",
      pt: "Tóquio",
    });
  });

  it("ignores empty values and non-name tags", () => {
    expect(extractOsmNames({ name: "  ", "name:en": "Berlin", boundary: "administrative" })).toEqual({
      en: "Berlin",
    });
  });

  it("returns {} for missing tags", () => {
    expect(extractOsmNames(undefined)).toEqual({});
    expect(extractOsmNames(null)).toEqual({});
  });
});

describe("localeToNameKeys", () => {
  it("maps pt-BR to [pt-BR, pt] (OSM uses name:pt)", () => {
    expect(localeToNameKeys("pt-BR")).toEqual(["pt-BR", "pt"]);
  });

  it("returns [locale] for locales with no mapping change", () => {
    expect(localeToNameKeys("en")).toEqual(["en"]);
    expect(localeToNameKeys("es")).toEqual(["es"]);
  });

  it("returns [locale] for a locale outside the registry", () => {
    expect(localeToNameKeys("ja")).toEqual(["ja"]);
  });

  it("returns [locale] for an Object prototype key", () => {
    expect(localeToNameKeys("constructor")).toEqual(["constructor"]);
  });
});

describe("mergeAreaNames", () => {
  it("later maps win on key conflicts", () => {
    expect(
      mergeAreaNames({ en: "A", pt: "B" }, { en: "C", ja: "D" })
    ).toEqual({ en: "C", pt: "B", ja: "D" });
  });

  it("tolerates null/undefined", () => {
    expect(mergeAreaNames(null, { en: "X" }, undefined)).toEqual({ en: "X" });
  });
});

describe("resolveAreaName", () => {
  const area = {
    name: "東京都",
    names: { default: "東京都", en: "Tokyo", ja: "東京都", pt: "Tóquio" },
  };

  it("uses the exact locale key when present", () => {
    expect(resolveAreaName(area, "en")).toBe("Tokyo");
  });

  it("maps pt-BR to the pt tag", () => {
    expect(resolveAreaName(area, "pt-BR")).toBe("Tóquio");
  });

  it("prefers an exact pt-BR tag over pt", () => {
    const a = { name: "x", names: { "pt-BR": "São Paulo BR", pt: "São Paulo" } };
    expect(resolveAreaName(a, "pt-BR")).toBe("São Paulo BR");
  });

  it("maps zh-CN to the zh tag when there is no zh-Hans", () => {
    const a = { name: "上海市", names: { default: "上海市", en: "Shanghai", zh: "上海" } };
    expect(resolveAreaName(a, "zh-CN")).toBe("上海");
  });

  it("prefers zh-Hans over zh-Hant for zh-CN", () => {
    const a = {
      name: "臺北市",
      names: { default: "臺北市", en: "Taipei", "zh-Hant": "臺北市", "zh-Hans": "台北市" },
    };
    expect(resolveAreaName(a, "zh-CN")).toBe("台北市");
  });

  it("falls back to English when the locale has no tag", () => {
    expect(resolveAreaName(area, "es")).toBe("Tokyo");
  });

  it("falls back to the OSM default when there is no name:en", () => {
    const a = { name: "x", names: { default: "東京都", pt: "Tóquio" } };
    expect(resolveAreaName(a, "en")).toBe("東京都");
  });

  it("falls back to area.name when names is missing", () => {
    expect(resolveAreaName({ name: "Fallback City" }, "en")).toBe("Fallback City");
    expect(resolveAreaName({ name: "Fallback City", names: null }, "pt-BR")).toBe(
      "Fallback City"
    );
  });
});

describe("resolveDatasetAreaName", () => {
  it("resolves from the joined area's localized names", () => {
    const dataset = {
      cityName: "München",
      area: { name: "München", names: { en: "Munich", pt: "Munique" } },
    };
    expect(resolveDatasetAreaName(dataset, "pt-BR")).toBe("Munique");
    expect(resolveDatasetAreaName(dataset, "en")).toBe("Munich");
  });

  it("falls back to cityName when the area has no name", () => {
    const dataset = { cityName: "Legacy City", area: { name: null, names: null } };
    expect(resolveDatasetAreaName(dataset, "en")).toBe("Legacy City");
  });
});

describe("toStoredNames", () => {
  it("returns the map when non-empty, undefined when empty", () => {
    expect(toStoredNames({ en: "Tokyo" })).toEqual({ en: "Tokyo" });
    expect(toStoredNames({})).toBeUndefined();
  });
});

describe("resolveAreaTitleName", () => {
  const seo = (key: string, { area, parent }: { area: string; parent: string }) =>
    `${key}: ${area} / ${parent}`;
  const rio = { name: "Rio de Janeiro", state: "Rio de Janeiro", country: "Brazil" };

  it("names a city with its state, even when the state has the same name", () => {
    expect(resolveAreaTitleName({ ...rio, addresstype: "city" }, "en", seo)).toBe(
      "areaWithParent: Rio de Janeiro / Rio de Janeiro"
    );
  });

  it("names a state with its country, not with itself", () => {
    expect(resolveAreaTitleName({ ...rio, addresstype: "state" }, "en", seo)).toBe(
      "areaWithParent: Rio de Janeiro / Brazil"
    );
  });

  it("names a country alone, not with itself", () => {
    const mexico = { name: "Mexico", addresstype: "country", country: "Mexico" };
    expect(resolveAreaTitleName(mexico, "en", seo)).toBe("Mexico");
  });

  it("uses the localized Area name and keeps the name alone without parents", () => {
    const tokyo = { name: "東京都", names: { en: "Tokyo", pt: "Tóquio" } };
    expect(resolveAreaTitleName(tokyo, "pt-BR", seo)).toBe("Tóquio");
    expect(resolveAreaTitleName({ ...tokyo, country: "Japão" }, "pt-BR", seo)).toBe(
      "areaWithParent: Tóquio / Japão"
    );
  });
});
