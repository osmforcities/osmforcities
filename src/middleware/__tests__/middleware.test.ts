import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { routing } from "@/i18n/routing";
import middleware from "../../middleware";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

const ORIGIN = "http://localhost";

const SIGNED_IN_ONLY_PATHS = [
  "/dashboard",
  "/preferences",
  "/templates",
  "/users",
  "/users/x",
  "/datasets",
  "/template-hierarchy",
];

const OPEN_PATHS = [
  "",
  "/about",
  "/privacy",
  "/enter",
  "/explore",
  "/explore/featured",
  "/area/1",
  "/area/1/templates",
  "/area/1/topics/mobility",
  "/area/1/dataset/x",
  "/dataset",
  "/users-guide",
];

const inEveryLocale = (paths: string[]) =>
  routing.locales.flatMap((locale) =>
    paths.map((path) => [`/${locale}${path}`, locale] as const)
  );

async function redirectFor(path: string) {
  const response = await middleware(new NextRequest(`${ORIGIN}${path}`));
  return response.headers.get("location");
}

describe("signed-out visitors", () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue(null);
  });

  it.each(inEveryLocale(SIGNED_IN_ONLY_PATHS))("%s redirects to sign-in", async (path, locale) => {
    expect(await redirectFor(path)).toBe(`${ORIGIN}/${locale}/enter`);
  });

  it.each(SIGNED_IN_ONLY_PATHS)("%s without a locale moves under the default locale first", async (path) => {
    expect(await redirectFor(path)).toBe(`${ORIGIN}/en${path}`);
  });

  it.each(inEveryLocale(OPEN_PATHS))("%s opens", async (path) => {
    expect(await redirectFor(path)).toBeNull();
  });
});

describe("signed-in visitors", () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue({ user: { language: "zh-CN" } });
  });

  it.each(SIGNED_IN_ONLY_PATHS)("/zh-CN%s opens", async (path) => {
    expect(await redirectFor(`/zh-CN${path}`)).toBeNull();
  });

  it.each(["/en/area/1/dataset/x?tab=map", "/pt-BR/area/1/dataset/x?tab=map", "/area/1/dataset/x?tab=map"])(
    "%s redirects to the account language and keeps the query",
    async (path) => {
      expect(await redirectFor(path)).toBe(`${ORIGIN}/zh-CN/area/1/dataset/x?tab=map`);
    }
  );

  it("/en redirects to the home page in the account language", async () => {
    expect(await redirectFor("/en")).toBe(`${ORIGIN}/zh-CN`);
  });
});
