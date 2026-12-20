import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { localeMiddleware } from "../locale-middleware";

function redirectFor(acceptLanguage: string) {
  const response = localeMiddleware(
    new NextRequest("http://localhost/", { headers: { "accept-language": acceptLanguage } })
  );
  return new URL(response.headers.get("location") ?? "").pathname;
}

describe("localeMiddleware", () => {
  it.each(["zh", "zh-Hans", "zh-CN", "zh-SG"])("sends %s to Simplified Chinese", (header) => {
    expect(redirectFor(header)).toBe("/zh-CN");
  });

  it.each(["zh-TW", "zh-HK", "zh-MO", "zh-Hant", "zh-Hant-TW"])(
    "sends %s to English, not Simplified Chinese",
    (header) => {
      expect(redirectFor(header)).toBe("/en");
    }
  );

  it("takes the next supported language after Traditional Chinese", () => {
    expect(redirectFor("zh-TW,fr;q=0.9")).toBe("/fr");
  });

  it("keeps an explicit Simplified Chinese choice listed after Traditional", () => {
    expect(redirectFor("zh-TW,zh-CN;q=0.9")).toBe("/zh-CN");
  });

  it("still negotiates other languages", () => {
    expect(redirectFor("pt-BR,pt;q=0.9")).toBe("/pt-BR");
  });
});
