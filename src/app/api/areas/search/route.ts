import { NextRequest, NextResponse } from "next/server";
import { AVAILABLE_LOCALES, DEFAULT_LOCALE } from "@/i18n/constants";
import { NominatimBusyError } from "@/lib/nominatim";
import { searchAreas } from "@/lib/nominatim-search";
import { SECOND_MS } from "@/lib/time";
import { createLogger } from "@/lib/logger";

const log = createLogger("api/areas/search");

const MAX_TERM_LENGTH = 200;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const term = params.get("q") ?? "";
  if (term.length > MAX_TERM_LENGTH) {
    return NextResponse.json({ error: "Search term too long" }, { status: 400 });
  }
  const requested = params.get("lang");
  const language = AVAILABLE_LOCALES.find((locale) => locale === requested) ?? DEFAULT_LOCALE;

  try {
    const results = await searchAreas(term, language, {
      cacheOnly: params.get("cached") === "1",
      signal: request.signal,
    });
    return NextResponse.json({ results });
  } catch (error) {
    if (error instanceof NominatimBusyError) {
      return NextResponse.json(
        { error: "Search is busy, try again shortly" },
        {
          status: 429,
          headers: { "Retry-After": String(Math.ceil(error.retryAfterMs / SECOND_MS)) },
        }
      );
    }
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    log.error("Area search failed", { error });
    return NextResponse.json({ error: "Search failed" }, { status: 502 });
  }
}
