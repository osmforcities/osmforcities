import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextResponse } from "next/server";
import { auth } from "@/auth";
import middleware from "../../middleware";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

const PAGES = [
  ["Dataset page", "/area/271110/dataset/bicycle-parking"],
  ["Area page", "/area/271110"],
  ["topic page", "/area/271110/topics/mobility"],
  ["category page", "/area/271110/topics/mobility/cycling"],
] as const;
const LOCALES = ["en", "pt-BR"] as const;
const LOCALIZED_PAGES = PAGES.flatMap(([page, path]) =>
  LOCALES.map((locale) => [page, locale, `/${locale}${path}`] as const)
);

const ACCEPT_LANGUAGES = [undefined, "en-US,en;q=0.9", "pt-BR,pt;q=0.9", "de"];
const COOKIES_FROM_EARLIER_VISITS = [undefined, "NEXT_LOCALE=es", "language-preference=es"];
const VISITORS = ACCEPT_LANGUAGES.flatMap((acceptLanguage) =>
  COOKIES_FROM_EARLIER_VISITS.map((cookie) => ({ acceptLanguage, cookie }))
);

type Visitor = (typeof VISITORS)[number];

function request(path: string, { acceptLanguage, cookie }: Partial<Visitor> = {}) {
  const headers = new Headers();
  if (acceptLanguage) headers.set("accept-language", acceptLanguage);
  if (cookie) headers.set("cookie", cookie);
  return middleware(new NextRequest(`http://localhost${path}`, { headers }));
}

function headersSentToVisitor(response: NextResponse) {
  return [...response.headers].filter(([name]) => !name.startsWith("x-middleware-"));
}

function redirectPath(response: NextResponse) {
  return new URL(response.headers.get("location") ?? "").pathname;
}

describe("signed-out requests", () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue(null);
  });

  it.each(LOCALIZED_PAGES)("%s in %s sets no cookie", async (_page, _locale, path) => {
    for (const visitor of VISITORS) {
      const response = await request(path, visitor);
      expect(response.headers.getSetCookie(), JSON.stringify(visitor)).toEqual([]);
    }
  });

  it.each(LOCALIZED_PAGES)("%s in %s gets the same answer for every visitor", async (_page, locale, path) => {
    const [first, ...others] = await Promise.all(VISITORS.map((visitor) => request(path, visitor)));

    expect(first.headers.get("x-middleware-request-x-next-intl-locale")).toBe(locale);
    for (const other of others) {
      expect(other.headers.get("x-middleware-request-x-next-intl-locale")).toBe(locale);
      expect(headersSentToVisitor(other)).toEqual(headersSentToVisitor(first));
    }
  });

  it.each([
    ["no Accept-Language", "en", undefined],
    ["Accept-Language pt-BR,pt;q=0.9", "pt-BR", "pt-BR,pt;q=0.9"],
    ["Accept-Language zh-TW,fr;q=0.9", "fr", "zh-TW,fr;q=0.9"],
  ])("a path without a locale and %s redirects to %s", async (_header, locale, acceptLanguage) => {
    for (const [, path] of PAGES) {
      const response = await request(path, { acceptLanguage });
      expect(redirectPath(response)).toBe(`/${locale}${path}`);
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });
});

describe("signed-in requests", () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue({ user: { language: "es" } });
  });

  it("redirects to the account language", async () => {
    expect(redirectPath(await request("/en/area/271110"))).toBe("/es/area/271110");
    expect(redirectPath(await request("/area/271110"))).toBe("/es/area/271110");
  });

  it("prefers the language chosen in preferences on this browser", async () => {
    const response = await request("/en/area/271110", { cookie: "language-preference=pt-BR" });
    expect(redirectPath(response)).toBe("/pt-BR/area/271110");
  });

  it("stays on a page already in the account language", async () => {
    const response = await request("/es/area/271110");
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-request-x-next-intl-locale")).toBe("es");
  });
});
