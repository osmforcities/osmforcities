import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "fs";
import path from "path";

const SRC = path.join(process.cwd(), "src");
const ALLOW_MARKER = "physical-direction:";
const VALUE = String.raw`(?:\d[\d./]*|px|auto|full|\[[^\]\s]+\]|\([^)\s]+\))`;
const PHYSICAL_CLASS = new RegExp(
  String.raw`(?<![\w:-])(?:(?!rtl:|ltr:)(?:[\w*/-]*\[[^\]\s]+\]|[\w*/-]+):)*-?(?:(?:m|p|scroll-m|scroll-p)[lr]-${VALUE}|(?:left|right)-${VALUE}|(?:text|float)-(?:left|right)|border-[lr](?:-${VALUE}|-[a-z]+(?:-\d+)?(?:\/\d+)?)?|rounded-[lr](?:-\w+)?|rounded-[tb][lr](?:-\w+)?)(?![\w/-])`,
  "g"
);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("Tailwind direction classes", () => {
  it("are logical (start/end), so layouts mirror in right-to-left locales", () => {
    const hits = sourceFiles(SRC).flatMap((file) => {
      const lines = readFileSync(file, "utf8").split("\n");
      return lines.flatMap((line, i) =>
        lines[i - 1]?.includes(ALLOW_MARKER)
          ? []
          : [...line.matchAll(PHYSICAL_CLASS)].map(
              (m) => `${path.relative(process.cwd(), file)}:${i + 1} ${m[0]}`
            )
      );
    });
    expect(hits).toEqual([]);
  });

  it("catches physical classes and leaves logical ones alone", () => {
    const sample = "ml-2 pr-4 left-0 -right-[3px] ml-(--gutter) text-left border-l-gray-200 border-r-white/15 border-l rounded-r-md md:pl-6 [&>ul]:pl-5 data-[open]:pl-2 group-data-[empty]:pr-2 max-[600px]:ml-2 *:ml-1 ms-2 pe-4 start-0 text-start space-x-2 rtl:left-0 group-data-[x]:rtl:left-0 left-to-right";
    expect(sample.match(PHYSICAL_CLASS)).toEqual([
      "ml-2", "pr-4", "left-0", "-right-[3px]", "ml-(--gutter)", "text-left", "border-l-gray-200", "border-r-white/15", "border-l", "rounded-r-md", "md:pl-6", "[&>ul]:pl-5", "data-[open]:pl-2", "group-data-[empty]:pr-2", "max-[600px]:ml-2", "*:ml-1",
    ]);
  });
});
