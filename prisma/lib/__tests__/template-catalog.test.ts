import { describe, it, expect } from "vitest";
import * as yaml from "js-yaml";
import { buildOverpassQuery, loadCatalog } from "../template-catalog";
import { AVAILABLE_LOCALES } from "../../../src/i18n/constants";

const translation = (name: string) => ({
  name: { en: name, pt: `${name} pt`, es: `${name} es`, fr: `${name} fr`, de: `${name} de`, ar: `${name} ar`, "zh-CN": `${name} zh` },
  desc: { en: `${name} here`, pt: `${name} aqui`, es: `${name} aquí`, fr: `${name} ici`, de: `${name} hier`, ar: `${name} هنا`, "zh-CN": `${name} 这里` },
});

const baseLogic = {
  templates: [
    ["benches", "amenity=bench", "amenities", "bench_with_backrest"],
    ["parking", "amenity=parking;amenity=parking_space", "roads", "car_on_parking_line"],
    ["parking-spaces", "amenity=parking_space", "roads", "car_on_parking_line", "parking"],
  ],
  categories: {
    "public-services": { icon: "Landmark" },
    amenities: { icon: "Sofa", parent: "public-services" },
    mobility: { icon: "BusFront" },
    roads: { icon: "Route", parent: "mobility" },
  },
};

const baseI18n = {
  templates: {
    benches: translation("Benches"),
    parking: translation("Parking"),
    "parking-spaces": translation("Parking spaces"),
  },
};

function load(logic: Record<string, unknown> = {}, i18n: Record<string, unknown> = baseI18n) {
  return loadCatalog({
    logic: yaml.dump({ ...baseLogic, ...logic }),
    i18n: yaml.dump(i18n),
  });
}

const without = (record: Record<string, unknown>, key: string) =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

const messages = (catalog: ReturnType<typeof load>) => catalog.errors.map((e) => e.message);
const paths = (catalog: ReturnType<typeof load>) => catalog.errors.map((e) => `${e.file} ${e.path}`);

describe("loadCatalog", () => {
  it("loads a valid catalog with names and descriptions in every app locale", () => {
    const catalog = load({ filterableTags: { benches: ["backrest"] }, defaultView: { benches: "backrest" } });
    expect(catalog.errors).toEqual([]);
    const benches = catalog.templates.find((t) => t.id === "benches");
    expect(benches).toMatchObject({
      name: { en: "Benches", "pt-BR": "Benches pt", es: "Benches es", fr: "Benches fr", de: "Benches de", ar: "Benches ar", "zh-CN": "Benches zh" },
      description: { en: "Benches here", "pt-BR": "Benches aqui" },
      category: "amenities",
      icon: "bench_with_backrest",
      tags: ["amenity=bench"],
      filterableTags: ["backrest"],
      defaultView: "backrest",
    });
    expect(benches?.overpassQuery).toContain('node["amenity"="bench"]');
    expect(catalog.templates.find((t) => t.id === "parking-spaces")?.parent).toBe("parking");
    expect(catalog.categories).toContainEqual({ slug: "roads", icon: "Route", parent: "mobility" });
  });

  it.each([
    ["too short", ["benches-2", "amenity=bench"]],
    ["too long", ["benches-2", "amenity=bench", "amenities", "bench_with_backrest", "benches", "extra"]],
    ["not a list", "benches-2"],
  ])("reports a row that is %s by its index", (_, row) => {
    const catalog = load({ templates: [...baseLogic.templates, row] });
    expect(paths(catalog)).toEqual(["templates.yml templates[3]"]);
    expect(messages(catalog)[0]).toContain("[id, query, category, icon, parent?]");
    expect(catalog.templates.map((t) => t.id)).not.toContain("benches-2");
  });

  it("reports a row with a malformed id or query", () => {
    const catalog = load({
      templates: [...baseLogic.templates, ["Bad_Id", "=value", "roads", "bench_with_backrest"]],
    });
    expect(paths(catalog)).toEqual(["templates.yml templates[3][0]", "templates.yml templates[3][1]"]);
  });

  it.each(["Amenity=bench", "amenity =bench", "amenity bench", "amenity=bench ", " amenity=bench", "a=b=c", "amenity=bench;"])(
    "reports the malformed selector %j",
    (selector) => {
      const catalog = load({ templates: [...baseLogic.templates, ["seats", selector, "amenities", "bench_with_backrest"]] });
      expect(paths(catalog)).toEqual(["templates.yml templates[3][1]"]);
    },
  );

  it.each(["sidewalk:right=separate", "amenity", "species=*", "brand=Eat Fresh", "natural=tree&species=*;natural=tree_row"])(
    "accepts the selector %j",
    (selector) => {
      const catalog = load({ templates: [...baseLogic.templates, ["seats", selector, "amenities", "bench_with_backrest"]] });
      expect(paths(catalog)).not.toContain("templates.yml templates[3][1]");
    },
  );

  it("reports a duplicate template id", () => {
    const catalog = load({ templates: [...baseLogic.templates, baseLogic.templates[0]] });
    expect(messages(catalog)).toEqual(['Duplicate template id: "benches"']);
  });

  it("reports a filterableTags key naming an unknown template", () => {
    const catalog = load({ filterableTags: { benchez: ["backrest"] } });
    expect(paths(catalog)).toEqual(["templates.yml filterableTags.benchez"]);
    expect(messages(catalog)).toEqual(['filterableTags references unknown template id: "benchez"']);
  });

  it("reports a parent whose query does not cover a child selector", () => {
    const catalog = load({
      templates: [
        ...baseLogic.templates.slice(0, 2),
        ["parking-spaces", "amenity=parking_space", "roads", "car_on_parking_line", "benches"],
      ],
    });
    expect(messages(catalog)).toEqual([
      'Template "benches" selector does not cover child "parking-spaces" selector "amenity=parking_space"',
    ]);
  });

  it("accepts a child selector that narrows a parent selector with &", () => {
    const catalog = load({
      templates: [
        ...baseLogic.templates.slice(0, 2),
        ["parking-spaces", "amenity=parking&access=private", "roads", "car_on_parking_line", "parking"],
      ],
    });
    expect(catalog.errors).toEqual([]);
  });

  it.each([
    ["amenity", "amenity=parking_space"],
    ["amenity=*", "amenity=parking_space"],
    ["amenity=", "amenity=parking_space"],
    ["amenity=parking&access=private", "access=private&amenity=parking"],
    ["amenity=parking", "access=private&amenity=parking"],
  ])("accepts parent selector %j covering child selector %j", (parentSelector, childSelector) => {
    const catalog = load({
      templates: [
        baseLogic.templates[0],
        ["parking", parentSelector, "roads", "car_on_parking_line"],
        ["parking-spaces", childSelector, "roads", "car_on_parking_line", "parking"],
      ],
    });
    expect(catalog.errors).toEqual([]);
  });

  it.each([
    ["amenity=parking&access=private", "amenity=parking"],
    ["amenity=parking", "amenity=parking_space"],
    ["amenity=parking", "parking=surface"],
  ])("reports parent selector %j not covering child selector %j", (parentSelector, childSelector) => {
    const catalog = load({
      templates: [
        baseLogic.templates[0],
        ["parking", parentSelector, "roads", "car_on_parking_line"],
        ["parking-spaces", childSelector, "roads", "car_on_parking_line", "parking"],
      ],
    });
    expect(messages(catalog)).toEqual([
      `Template "parking" selector does not cover child "parking-spaces" selector "${childSelector}"`,
    ]);
  });

  it("reports an unknown parent template and an undeclared category", () => {
    const catalog = load({
      templates: [["benches", "amenity=bench", "seating", "bench_with_backrest", "furniture"]],
    }, { templates: { benches: translation("Benches") } });
    expect(messages(catalog)).toEqual([
      'Template "benches" references undeclared category: "seating"',
      'Template "benches" references unknown parent id: "furniture"',
    ]);
  });

  describe("categories", () => {
    const withCategories = (categories: Record<string, unknown>) =>
      load({ templates: [], categories }, { templates: {} });

    it("reports an unknown parent", () => {
      expect(messages(withCategories({ bus: { icon: "Bus", parent: "transit" } }))).toEqual([
        'Category "bus" references unknown parent: "transit"',
      ]);
    });

    it("reports a cycle and a self parent", () => {
      expect(
        messages(withCategories({ a: { icon: "Car", parent: "b" }, b: { icon: "Car", parent: "a" }, c: { icon: "Car", parent: "c" } })),
      ).toEqual([
        'Category "a" must have a topic as parent, not "b"',
        'Category "b" must have a topic as parent, not "a"',
        'Category "c" must have a topic as parent, not "c"',
      ]);
    });

    it("reports depth over 2", () => {
      expect(
        messages(
          withCategories({
            mobility: { icon: "Car" },
            transit: { icon: "Bus", parent: "mobility" },
            bus: { icon: "Bus", parent: "transit" },
          }),
        ),
      ).toEqual(['Category "bus" must have a topic as parent, not "transit"']);
    });

    it("reports a malformed entry or an empty parent", () => {
      expect(paths(withCategories({ bus: "Bus", tram: { icon: "Train", parent: "" } }))).toEqual([
        "templates.yml categories.bus",
        "templates.yml categories.tram.parent",
      ]);
    });

    it("reports a category icon that is not a lucide-react export", () => {
      expect(messages(withCategories({ mobility: { icon: "NotAnIcon" } }))).toEqual([
        'Category "mobility" icon "NotAnIcon" is not a lucide-react export',
      ]);
    });
  });

  it("reports a template icon missing from Pinhead and the custom icons", () => {
    const catalog = load({
      templates: [["benches", "amenity=bench", "amenities", "RockingChair"]],
    }, { templates: { benches: translation("Benches") } });
    expect(messages(catalog)).toEqual(['Template "benches" icon "RockingChair" is not a Pinhead or custom icon']);
  });

  it("accepts a template icon from prisma/custom-icons", () => {
    const catalog = load({
      templates: [["benches", "amenity=bench", "amenities", "stairs"]],
    }, { templates: { benches: translation("Benches") } });
    expect(catalog.errors).toEqual([]);
  });

  describe("defaultView", () => {
    it("reports an unknown template id", () => {
      expect(messages(load({ defaultView: { nope: "building" } }))).toEqual([
        'defaultView references unknown template id: "nope"',
      ]);
    });

    it("reports a tag outside the template's filterableTags", () => {
      expect(messages(load({ filterableTags: { benches: ["backrest"] }, defaultView: { benches: "material" } }))).toEqual([
        'defaultView["benches"]: "material" is not in its filterableTags',
      ]);
    });
  });

  describe("commonTemplates", () => {
    it("returns the ids in YAML order", () => {
      expect(load({ commonTemplates: ["parking", "benches"] }).commonTemplates).toEqual(["parking", "benches"]);
    });

    it("reports a missing id and a duplicate", () => {
      expect(messages(load({ commonTemplates: ["benches", "trees", "benches"] }))).toEqual([
        'commonTemplates: "trees" is not an active template',
        'commonTemplates: "benches" is listed twice',
      ]);
    });

    it("reports a non-list section", () => {
      expect(paths(load({ commonTemplates: { benches: 1 } }))).toEqual(["templates.yml commonTemplates"]);
    });
  });

  describe("replacedBy", () => {
    it("returns the map", () => {
      const catalog = load({ replacedBy: { seats: "benches" } });
      expect(catalog.errors).toEqual([]);
      expect(catalog.replacedBy).toEqual({ seats: "benches" });
    });

    it("reports an old id still active, a missing new id and a non-string value", () => {
      const catalog = load({ replacedBy: { benches: "parking", seats: "chairs", sofas: 42 } });
      expect(paths(catalog)).toEqual([
        "templates.yml replacedBy.sofas",
        "templates.yml replacedBy.benches",
        "templates.yml replacedBy.seats",
      ]);
      expect(messages(catalog).slice(1)).toEqual([
        'replacedBy: "benches" is still an active template, remove it from templates first',
        'replacedBy["seats"]: "chairs" is not an active template',
      ]);
    });

    it("reports a replacement that is itself replaced", () => {
      expect(messages(load({ replacedBy: { seats: "chairs", chairs: "benches" } }))).toEqual([
        'replacedBy["seats"]: "chairs" is not an active template',
      ]);
    });
  });

  describe("demonstrators", () => {
    it("returns the section keyed by template id", () => {
      const catalog = load({ demonstrators: { benches: [{ area: 54517, note: "Rennes" }, { area: 451516 }] } });
      expect(catalog.errors).toEqual([]);
      expect(catalog.demonstrators.benches).toHaveLength(2);
    });

    it("reports an unknown id, a bad area, a non-object entry and a non-string note", () => {
      const catalog = load({
        demonstrators: {
          benchez: [{ area: 1 }],
          benches: [{ area: 1.5 }, { area: -3 }, 54517, { area: 1, note: 42 }],
        },
      });
      expect(paths(catalog)).toEqual([
        "templates.yml demonstrators.benches[0].area",
        "templates.yml demonstrators.benches[1].area",
        "templates.yml demonstrators.benches[2]",
        "templates.yml demonstrators.benches[3].note",
        "templates.yml demonstrators.benchez",
      ]);
    });
  });

  describe("translations", () => {
    const withBenches = (benches: unknown) => load({}, { templates: { ...baseI18n.templates, benches } });

    it("reports a missing name and description", () => {
      const { name, desc } = translation("Benches");
      expect(messages(withBenches({ name: without(name, "fr"), desc: without(desc, "de") }))).toEqual([
        'Template "benches" has no fr name',
        'Template "benches" has no de description',
      ]);
    });

    it("reports a template with no translation entry", () => {
      expect(load({}, { templates: without(baseI18n.templates, "benches") }).errors).toHaveLength(AVAILABLE_LOCALES.length * 2);
    });

    it("reports names shared within a locale", () => {
      const catalog = load({}, { templates: { ...baseI18n.templates, parking: { ...translation("Parking"), name: translation("Benches").name } } });
      expect(messages(catalog)).toContain('Templates "benches" and "parking" share the en name "Benches"');
    });

    it("reports a description equal to its name or over 60 characters", () => {
      const benches = translation("Benches");
      const catalog = withBenches({ ...benches, desc: { ...benches.desc, en: "Benches", pt: "x".repeat(61) } });
      expect(messages(catalog)).toEqual([
        'Template "benches" en description equals its name',
        'Template "benches" pt description is over 60 characters',
      ]);
    });

    it("reports a translation for an unknown template id", () => {
      const catalog = load({}, { templates: { ...baseI18n.templates, benchez: translation("Benchez") } });
      expect(paths(catalog)).toEqual(["templates.i18n.yml templates.benchez"]);
    });
  });

  it("reports every problem of a broken catalog together", () => {
    const catalog = load(
      {
        templates: [...baseLogic.templates, ["benches"], baseLogic.templates[1], ["trees", "natural=tree", "amenities", "RockingChair"]],
        filterableTags: { benchez: ["backrest"] },
      },
      { templates: { ...baseI18n.templates, trees: { name: { en: "Trees" }, desc: {} } } },
    );
    expect(messages(catalog)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("[id, query, category, icon, parent?]"),
        'Duplicate template id: "parking"',
        'filterableTags references unknown template id: "benchez"',
        'Template "trees" icon "RockingChair" is not a Pinhead or custom icon',
        'Template "trees" has no pt name',
      ]),
    );
  });

  it("reports unknown keys instead of dropping them", () => {
    const catalog = load(
      {
        categories: { ...baseLogic.categories, roads: { icon: "Route", parnet: "mobility" } },
        commonTemplate: ["benches"],
      },
      { templates: { ...baseI18n.templates, benches: { ...translation("Benches"), descr: {} } } },
    );
    expect(catalog.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ file: "templates.yml", path: "categories.roads", message: expect.stringContaining("parnet") }),
        expect.objectContaining({ file: "templates.yml", path: "", message: expect.stringContaining("commonTemplate") }),
        expect.objectContaining({ file: "templates.i18n.yml", path: "templates.benches", message: expect.stringContaining("descr") }),
      ]),
    );
    expect(catalog.templates.map((t) => t.id)).toEqual(["benches", "parking", "parking-spaces"]);
  });

  it("keeps checking the rest of the catalog when a whole section is malformed", () => {
    const catalog = load({
      templates: [...baseLogic.templates, baseLogic.templates[0]],
      commonTemplates: "benches",
      replacedBy: ["seats"],
    });
    expect(paths(catalog)).toEqual([
      "templates.yml commonTemplates",
      "templates.yml replacedBy",
      "templates.yml templates",
    ]);
    expect(messages(catalog)[2]).toBe('Duplicate template id: "benches"');
  });

  it("reports a file that is not valid YAML", () => {
    const catalog = loadCatalog({ logic: "templates: [", i18n: yaml.dump(baseI18n) });
    expect(catalog.errors).toHaveLength(1);
    expect(catalog.errors[0].file).toBe("templates.yml");
    expect(catalog.templates).toEqual([]);
  });

  it("reports a missing templates section", () => {
    const catalog = loadCatalog({ logic: yaml.dump(without(baseLogic, "templates")), i18n: yaml.dump(baseI18n) });
    expect(catalog.errors[0]).toEqual({ file: "templates.yml", path: "templates", message: "Invalid input: expected array, received undefined" });
    expect(catalog.templates).toEqual([]);
  });
});

describe("buildOverpassQuery", () => {
  it("builds an exact-match query for key=value", () => {
    const query = buildOverpassQuery("amenity=restaurant");
    expect(query).toContain('node["amenity"="restaurant"]');
    expect(query).toContain('way["amenity"="restaurant"]');
    expect(query).toContain('relation["amenity"="restaurant"]');
    expect(query).toContain("area.searchArea");
  });

  it("builds query for key-only", () => {
    const query = buildOverpassQuery("sport");
    expect(query).toContain('node["sport"]');
    expect(query).toContain('way["sport"]');
    expect(query).toContain('relation["sport"]');
  });

  it("keeps the semicolon regex for multi-value keys (sport=soccer;basketball)", () => {
    const query = buildOverpassQuery("sport=soccer");
    expect(query).toContain('node["sport"~"(^|;)soccer(;|$)"]');
    expect(query).toContain('way["sport"~"(^|;)soccer(;|$)"]');
    expect(query).toContain('relation["sport"~"(^|;)soccer(;|$)"]');
  });

  it("keeps the semicolon regex for the other multi-value keys", () => {
    expect(buildOverpassQuery("healthcare=laboratory")).toContain('"healthcare"~"(^|;)laboratory(;|$)"');
    expect(buildOverpassQuery("traffic_sign=maxspeed")).toContain('"traffic_sign"~"(^|;)maxspeed(;|$)"');
    expect(buildOverpassQuery("traffic_calming=bump")).toContain('"traffic_calming"~"(^|;)bump(;|$)"');
  });

  it("matches semicolon-combined tag values (e.g. vending=drinks;food)", () => {
    const query = buildOverpassQuery("amenity=vending_machine&vending=food");
    expect(query).toContain('["amenity"="vending_machine"]');
    expect(query).toContain('"vending"~"(^|;)food(;|$)"');
  });

  it("escapes regex metacharacters for multi-value keys", () => {
    expect(buildOverpassQuery("healthcare=Eat+Fresh")).toContain('"healthcare"~"(^|;)Eat\\+Fresh(;|$)"');
  });

  it("does not regex-escape exact-match values", () => {
    expect(buildOverpassQuery("brand=Eat+Fresh")).toContain('node["brand"="Eat+Fresh"]');
  });

  it("escapes quotes and backslashes in exact-match values", () => {
    expect(buildOverpassQuery('name=A"B\\C')).toContain('node["name"="A\\"B\\\\C"]');
  });

  it("builds query for composite tags with ; separator", () => {
    const query = buildOverpassQuery("natural=tree;natural=tree_row");
    expect(query).toContain('node["natural"="tree"]');
    expect(query).toContain('node["natural"="tree_row"]');
    expect(query).toContain('way["natural"="tree"]');
    expect(query).toContain('way["natural"="tree_row"]');
    expect(query).toContain('relation["natural"="tree"]');
    expect(query).toContain('relation["natural"="tree_row"]');
  });

  it("builds query for mixed key-only and key=value composites", () => {
    const query = buildOverpassQuery("sport;sport=football");
    expect(query).toContain('node["sport"]');
    expect(query).toContain('node["sport"~"(^|;)football(;|$)"]');
  });

  it("builds query for AND conditions with & separator", () => {
    const query = buildOverpassQuery("natural=tree&species=*");
    expect(query).toContain('node["natural"="tree"]["species"]');
    expect(query).toContain('way["natural"="tree"]["species"]');
    expect(query).toContain('relation["natural"="tree"]["species"]');
  });

  it("builds query for multiple AND conditions", () => {
    expect(buildOverpassQuery("highway=path&surface=paved&lit=yes")).toContain(
      'node["highway"="path"]["surface"="paved"]["lit"="yes"]',
    );
  });

  it("builds query for mixed OR and AND", () => {
    const query = buildOverpassQuery("highway=footway;highway=path&surface=paved");
    expect(query).toContain('node["highway"="footway"]');
    expect(query).toContain('node["highway"="path"]["surface"="paved"]');
  });

  it("uses the indexed fast path for the traffic-lights template", () => {
    const query = buildOverpassQuery("highway=traffic_signals");
    expect(query).toContain('node["highway"="traffic_signals"]');
    expect(query).not.toContain("~");
  });
});
