import createMiddleware from "next-intl/middleware";
import { NextRequest } from "next/server";
import { routing } from "./routing";

const intlMiddleware = createMiddleware(routing);

// The locale matcher treats Traditional Chinese as close to zh-CN, but the app has no Traditional Chinese
const TRADITIONAL_CHINESE = /^zh-(hant|tw|hk|mo)\b/i;

function withoutTraditionalChinese(acceptLanguage: string): string {
  return acceptLanguage
    .split(",")
    .filter((range) => !TRADITIONAL_CHINESE.test(range.trim()))
    .join(",");
}

export function localeMiddleware(req: NextRequest) {
  const acceptLanguage = req.headers.get("accept-language");
  if (!acceptLanguage) return intlMiddleware(req);

  const headers = new Headers(req.headers);
  headers.set("accept-language", withoutTraditionalChinese(acceptLanguage));
  return intlMiddleware(new NextRequest(req, { headers }));
}
