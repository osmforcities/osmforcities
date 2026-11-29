import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { loadCatalog } from "../template-catalog";
import { isPinheadIcon, readPinheadPaths } from "../pinhead";

describe("readPinheadPaths", () => {
  it("returns the path data of an icon", () => {
    const paths = readPinheadPaths("bench_with_backrest");
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((d) => d.startsWith("M"))).toBe(true);
  });

  it("reads icons Pinhead lacks from prisma/custom-icons", () => {
    expect(isPinheadIcon("stairs")).toBe(true);
    expect(readPinheadPaths("stairs")).toHaveLength(1);
  });

  it("throws on an unknown id", () => {
    expect(isPinheadIcon("not_an_icon")).toBe(false);
    expect(isPinheadIcon("../../package")).toBe(false);
    expect(() => readPinheadPaths("not_an_icon")).toThrow("Unknown Pinhead icon: not_an_icon");
  });
});

describe("template icon sprite", () => {
  it("has a symbol for every catalog template icon (run pnpm generate-icons)", () => {
    const spriteDir = join(__dirname, "../../../public/template-icons");
    const [sprite, ...extra] = readdirSync(spriteDir);
    expect(extra).toEqual([]);
    const svg = readFileSync(join(spriteDir, sprite), "utf8");
    const icons = new Set(loadCatalog().templates.map((t) => t.icon));
    expect([...icons].filter((icon) => !svg.includes(`<symbol id="${icon}"`))).toEqual([]);
  });
});
