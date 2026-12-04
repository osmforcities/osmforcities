import * as yaml from "js-yaml";
import { readFileSync } from "fs";
import { join } from "path";
import * as lucide from "lucide-react";
import { z } from "zod";
import { AVAILABLE_LOCALES, YML_LOCALE_MAP, type AvailableLocale } from "../../src/i18n/constants";
import { isPinheadIcon } from "./pinhead";

const LOGIC_FILE = "templates.yml";
const I18N_FILE = "templates.i18n.yml";
const MAX_DESCRIPTION_LENGTH = 60;

const YML_LOCALES = AVAILABLE_LOCALES.map((locale) => YML_LOCALE_MAP[locale]);

export interface CatalogTemplate {
  id: string;
  name: Record<AvailableLocale, string>;
  description: Record<AvailableLocale, string>;
  overpassQuery: string;
  category: string;
  icon: string;
  tags: string[];
  filterableTags: string[];
  defaultView: string | null;
  parent?: string;
}

export interface CatalogCategory {
  slug: string;
  icon: string;
  parent?: string;
}

export interface CatalogError {
  file: string;
  path: string;
  message: string;
}

export interface Catalog {
  templates: CatalogTemplate[];
  categories: CatalogCategory[];
  replacedBy: Record<string, string>;
  commonTemplates: string[];
  demonstrators: LogicData["demonstrators"];
  errors: CatalogError[];
}

export interface CatalogSources {
  logic: string;
  i18n: string;
}

// ; = OR, & = AND, a bare key or "key=" matches any value
const CONDITION = String.raw`[a-z_][a-z0-9_:]*(?:=(?:[^;&=\s](?:[^;&=]*[^;&=\s])?)?)?`;
const SELECTOR_PATTERN = new RegExp(`^${CONDITION}(?:[;&]${CONDITION})*$`);
const KEBAB_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const TemplateId = z.string().regex(KEBAB_PATTERN, "must be kebab-case");

const ROW_SHAPE = "row must be [id, query, category, icon, parent?]";

const TemplateRow = z
  .array(z.unknown(), { error: ROW_SHAPE })
  .refine((row) => row.length >= 4 && row.length <= 5, ROW_SHAPE)
  .pipe(
    z.tuple(
      [
        TemplateId,
        z.string().regex(SELECTOR_PATTERN, "must be key=value, joined by ; or &"),
        z.string().min(1),
        z.string().min(1),
        TemplateId.optional(),
      ],
    ),
  )
  .transform(([id, selector, category, icon, parent]) => ({
    id,
    selector,
    orGroups: selector.split(";"),
    category,
    icon,
    parent,
  }));

const LogicFile = z.object({
  templates: z.array(TemplateRow),
  categories: z.record(
    z.string(),
    z.object({ icon: z.string().min(1), parent: z.string().min(1).optional() }).strict(),
  ),
  filterableTags: z.record(z.string(), z.array(z.string().trim().min(1))).default({}),
  defaultView: z.record(z.string(), z.string()).default({}),
  commonTemplates: z.array(z.string()).default([]),
  replacedBy: z.record(z.string(), z.string()).default({}),
  demonstrators: z
    .record(
      z.string(),
      z.array(
        z.object({
          area: z.number().int().positive("must be a positive integer OSM relation id"),
          note: z.string().optional(),
        }).strict(),
      ),
    )
    .default({}),
}).strict();

const I18nFile = z.object({
  templates: z.record(
    z.string(),
    z.object({
      name: z.record(z.string(), z.string()).default({}),
      desc: z.record(z.string(), z.string()).default({}),
    }).strict(),
  ),
}).strict();

type LogicData = z.infer<typeof LogicFile>;
type I18nData = z.infer<typeof I18nFile>;
type Row = LogicData["templates"][number];
type ReportError = (path: string, message: string) => void;

export function formatCatalogErrors(errors: CatalogError[]): string {
  return errors.map((e) => `  ${e.file} ${e.path}: ${e.message}`).join("\n");
}

function readCatalogFiles(): CatalogSources {
  const dir = join(__dirname, "..");
  return {
    logic: readFileSync(join(dir, LOGIC_FILE), "utf8"),
    i18n: readFileSync(join(dir, I18N_FILE), "utf8"),
  };
}

function formatPath(path: PropertyKey[]): string {
  return path
    .map((segment, i) => (typeof segment === "number" ? `[${segment}]` : i === 0 ? String(segment) : `.${String(segment)}`))
    .join("");
}

/** A bad row or map entry is dropped so the rest of the file still reaches the cross-section rules. */
function parseFile<T extends z.ZodTypeAny>(
  schema: T,
  file: string,
  source: string,
  errors: CatalogError[],
): z.infer<T> | undefined {
  let raw: unknown;
  try {
    raw = yaml.load(source);
  } catch (error) {
    errors.push({ file, path: "", message: error instanceof Error ? error.message : String(error) });
    return undefined;
  }

  const first = schema.safeParse(raw);
  if (first.success) return first.data;

  const pruned = { ...(raw as Record<string, unknown>) };
  const entries = new Map<string, Set<string | number>>();
  for (const issue of first.error.issues) {
    errors.push({ file, path: formatPath(issue.path), message: issue.message });
    // YAML keys are never symbols.
    const [section, entry] = issue.path as (string | number)[];
    if (section === undefined) {
      if (issue.code !== "unrecognized_keys") return undefined;
      for (const key of issue.keys) delete pruned[key];
      continue;
    }
    if (entry === undefined) {
      pruned[section] = issue.code === "invalid_type" && issue.expected === "array" ? [] : {};
    } else {
      entries.set(String(section), (entries.get(String(section)) ?? new Set()).add(entry));
    }
  }

  for (const [section, bad] of entries) {
    const value = pruned[section];
    pruned[section] = Array.isArray(value)
      ? value.filter((_, i) => !bad.has(i))
      : Object.fromEntries(Object.entries(value as object).filter(([key]) => !bad.has(key)));
  }
  const second = schema.safeParse(pruned);
  return second.success ? second.data : undefined;
}

export function loadCatalog(sources: CatalogSources = readCatalogFiles()): Catalog {
  const errors: CatalogError[] = [];
  const logic = parseFile(LogicFile, LOGIC_FILE, sources.logic, errors);
  const i18n = parseFile(I18nFile, I18N_FILE, sources.i18n, errors);
  if (!logic) {
    return { templates: [], categories: [], replacedBy: {}, commonTemplates: [], demonstrators: {}, errors };
  }

  const logicError: ReportError = (path, message) => errors.push({ file: LOGIC_FILE, path, message });
  const rows = uniqueRows(logic.templates, logicError);
  const ids = new Set(rows.map((row) => row.id));

  const categories = checkCategories(logic.categories, logicError);
  const declared = new Set(categories.map((c) => c.slug));
  for (const row of rows) {
    if (!declared.has(row.category)) {
      logicError("templates", `Template "${row.id}" references undeclared category: "${row.category}"`);
    }
    if (row.parent && !ids.has(row.parent)) {
      logicError("templates", `Template "${row.id}" references unknown parent id: "${row.parent}"`);
    }
  }
  checkParentsCoverChildren(rows, logicError);

  checkSections(logic, ids, logicError);
  checkIcons(rows, categories, logicError);
  if (i18n) checkTranslations(rows, ids, i18n, (path, message) => errors.push({ file: I18N_FILE, path, message }));

  const templates = rows.map((row): CatalogTemplate => {
    const translation = i18n?.templates[row.id];
    const inLocales = (byYmlLocale: Record<string, string> | undefined) =>
      Object.fromEntries(
        AVAILABLE_LOCALES.map((locale) => [locale, byYmlLocale?.[YML_LOCALE_MAP[locale]] ?? ""]),
      ) as Record<AvailableLocale, string>;
    return {
      id: row.id,
      name: inLocales(translation?.name),
      description: inLocales(translation?.desc),
      overpassQuery: buildOverpassQuery(row.selector),
      category: row.category,
      icon: row.icon,
      tags: row.orGroups,
      filterableTags: logic.filterableTags[row.id] ?? [],
      defaultView: logic.defaultView[row.id] ?? null,
      parent: row.parent,
    };
  });

  return {
    templates,
    categories,
    replacedBy: logic.replacedBy,
    commonTemplates: logic.commonTemplates,
    demonstrators: logic.demonstrators,
    errors,
  };
}

function checkSections(logic: LogicData, ids: Set<string>, error: ReportError): void {
  for (const id of Object.keys(logic.filterableTags)) {
    if (!ids.has(id)) error(`filterableTags.${id}`, `filterableTags references unknown template id: "${id}"`);
  }
  for (const [id, tag] of Object.entries(logic.defaultView)) {
    if (!ids.has(id)) {
      error(`defaultView.${id}`, `defaultView references unknown template id: "${id}"`);
    } else if (!(logic.filterableTags[id] ?? []).includes(tag)) {
      error(`defaultView.${id}`, `defaultView["${id}"]: "${tag}" is not in its filterableTags`);
    }
  }
  const seenCommon = new Set<string>();
  for (const id of logic.commonTemplates) {
    if (!ids.has(id)) error("commonTemplates", `commonTemplates: "${id}" is not an active template`);
    else if (seenCommon.has(id)) error("commonTemplates", `commonTemplates: "${id}" is listed twice`);
    seenCommon.add(id);
  }
  for (const [oldId, newId] of Object.entries(logic.replacedBy)) {
    if (ids.has(oldId)) {
      error(`replacedBy.${oldId}`, `replacedBy: "${oldId}" is still an active template, remove it from templates first`);
    } else if (!ids.has(newId)) {
      error(`replacedBy.${oldId}`, `replacedBy["${oldId}"]: "${newId}" is not an active template`);
    }
  }
  for (const id of Object.keys(logic.demonstrators)) {
    if (!ids.has(id)) error(`demonstrators.${id}`, `demonstrators references unknown template id: "${id}"`);
  }
}

function uniqueRows(rows: Row[], error: ReportError): Row[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.id)) {
      error("templates", `Duplicate template id: "${row.id}"`);
      return false;
    }
    seen.add(row.id);
    return true;
  });
}

/** A parent is always a topic, so the tree is at most topic -> child, with no cycles. */
function checkCategories(
  raw: LogicData["categories"],
  error: ReportError,
): CatalogCategory[] {
  const categories = Object.entries(raw).map(([slug, { icon, parent }]) => ({ slug, icon, parent }));
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  for (const category of categories) {
    if (!category.parent) continue;
    const parent = bySlug.get(category.parent);
    if (!parent) {
      error(`categories.${category.slug}`, `Category "${category.slug}" references unknown parent: "${category.parent}"`);
    } else if (parent.parent) {
      error(`categories.${category.slug}`, `Category "${category.slug}" must have a topic as parent, not "${category.parent}"`);
    }
  }
  return categories;
}

function checkParentsCoverChildren(rows: Row[], error: ReportError): void {
  const orGroupsById = new Map(rows.map((row) => [row.id, row.orGroups]));
  for (const child of rows) {
    const parentGroups = child.parent && orGroupsById.get(child.parent);
    if (!parentGroups) continue;
    for (const group of child.orGroups) {
      if (!parentGroups.some((parentGroup) => groupCovers(parentGroup, group))) {
        error("templates", `Template "${child.parent}" selector does not cover child "${child.id}" selector "${group}"`);
      }
    }
  }
}

function parseCondition(condition: string): [key: string, value: string] {
  const [key, value = ""] = condition.split("=");
  return [key, value];
}

function isWildcard(value: string): boolean {
  return value === "" || value === "*";
}

function groupCovers(parentGroup: string, childGroup: string): boolean {
  const childValues = new Map(childGroup.split("&").map(parseCondition));
  return parentGroup.split("&").map(parseCondition).every(([key, value]) => {
    const childValue = childValues.get(key);
    return childValue !== undefined && (isWildcard(value) || childValue === value);
  });
}

function checkIcons(
  rows: Row[],
  categories: CatalogCategory[],
  error: ReportError,
): void {
  for (const { slug, icon } of categories) {
    if (!(icon in lucide)) error(`categories.${slug}`, `Category "${slug}" icon "${icon}" is not a lucide-react export`);
  }
  for (const { id, icon } of rows) {
    if (!isPinheadIcon(icon)) error("templates", `Template "${id}" icon "${icon}" is not a Pinhead or custom icon`);
  }
}

function checkTranslations(
  rows: Row[],
  ids: Set<string>,
  i18n: I18nData,
  error: ReportError,
): void {
  for (const id of Object.keys(i18n.templates)) {
    if (!ids.has(id)) error(`templates.${id}`, `Translation for unknown template id: "${id}"`);
  }

  const idByName = new Map<string, string>();
  for (const { id } of rows) {
    for (const locale of YML_LOCALES) {
      const name = i18n.templates[id]?.name[locale];
      const desc = i18n.templates[id]?.desc[locale];
      if (!name) error(`templates.${id}.name.${locale}`, `Template "${id}" has no ${locale} name`);
      if (!desc) error(`templates.${id}.desc.${locale}`, `Template "${id}" has no ${locale} description`);
      if (name && desc === name) {
        error(`templates.${id}.desc.${locale}`, `Template "${id}" ${locale} description equals its name`);
      }
      if (desc && desc.length > MAX_DESCRIPTION_LENGTH) {
        error(`templates.${id}.desc.${locale}`, `Template "${id}" ${locale} description is over ${MAX_DESCRIPTION_LENGTH} characters`);
      }
      if (!name) continue;
      const clash = idByName.get(`${locale}:${name}`);
      if (clash) error(`templates.${id}.name.${locale}`, `Templates "${clash}" and "${id}" share the ${locale} name "${name}"`);
      else idByName.set(`${locale}:${name}`, id);
    }
  }
}

// Values OSM routinely semicolon-combines, see "Value matching" in docs/features/template-management.md
const MULTI_VALUE_KEYS = new Set([
  "content",
  "healthcare",
  "social_facility:for",
  "species",
  "sport",
  "traffic_calming",
  "traffic_sign",
  "vending",
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeQuoted(value: string): string {
  return value.replace(/[\\"]/g, "\\$&");
}

export function buildOverpassQuery(selector: string): string {
  const elements: string[] = [];
  for (const group of selector.split(";").map((p) => p.trim()).filter(Boolean)) {
    const tagFilters = group
      .split("&")
      .map((p) => p.trim())
      .filter(Boolean)
      .map(parseCondition)
      .map(([key, value]) => {
        if (isWildcard(value)) return `"${key}"`;
        return MULTI_VALUE_KEYS.has(key)
          ? `"${key}"~"(^|;)${escapeRegex(value)}(;|$)"`
          : `"${key}"="${escapeQuoted(value)}"`;
      });
    const filterStr = tagFilters.map((f) => `[${f}]`).join("");
    elements.push(
      `node${filterStr}(area.searchArea);`,
      `way${filterStr}(area.searchArea);`,
      `relation${filterStr}(area.searchArea);`,
    );
  }

  return `[out:json][timeout:25];
rel({OSM_RELATION_ID});
map_to_area -> .searchArea;
(
  ${elements.join("\n  ")}
);
out geom meta;`;
}
