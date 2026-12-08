import { after } from "next/server";
import { logger } from "@/lib/logger";

export type ClientInfo = {
  ip?: string;
  userAgent?: string;
  language?: string;
  referrer?: string;
};

type RequestHeaders = Pick<Headers, "get">;

// Without the visitor's user agent Umami drops the event as a bot: https://github.com/umami-software/umami/blob/v3.5.0/src/app/api/send/route.ts
export function getClientInfo(headers: RequestHeaders): ClientInfo {
  return {
    ip:
      headers.get("x-forwarded-for")?.split(",")[0].trim() ||
      headers.get("x-real-ip") ||
      undefined,
    userAgent: headers.get("user-agent") || undefined,
    language:
      headers
        .get("accept-language")
        ?.split(",")[0]
        .split(";")[0]
        .trim() || undefined,
    referrer: headers.get("referer") || undefined,
  };
}

// Best-effort, bounded by a 5s timeout, and never rejects: failures are logged
// so tracking can never break a user flow. Await it only where the response can
// wait; for API routes prefer `trackEventAfterRequest` (or wrap in `after()`)
// so analytics never delays the response. Page-view-type events belong in the
// client (`TrackView` component) so scrapers that never run JS don't count.
export async function trackEvent(
  eventName: string,
  url: string,
  clientInfo?: ClientInfo,
): Promise<void> {
  const websiteId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
  const umamiUrl = process.env.NEXT_PUBLIC_UMAMI_URL;

  if (!websiteId || !umamiUrl) return;

  const fetchHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (clientInfo?.ip) fetchHeaders["x-umami-client-ip"] = clientInfo.ip;
  if (clientInfo?.userAgent) fetchHeaders["user-agent"] = clientInfo.userAgent;

  try {
    const res = await fetch(`${umamiUrl}/api/send`, {
      method: "POST",
      headers: fetchHeaders,
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        type: "event",
        payload: {
          website: websiteId,
          url,
          name: eventName,
          hostname: process.env.NEXT_PUBLIC_APP_URL
            ? new URL(process.env.NEXT_PUBLIC_APP_URL).hostname
            : "",
          language: clientInfo?.language ?? "",
          referrer: clientInfo?.referrer ?? "",
          // Pass the visitor IP/UA in the payload (not just headers): Umami runs a
          // full MaxMind lookup on payload.ip and skips its provider-header
          // shortcut, so server-side events resolve country + region + city
          // (headers alone yielded country only). This is Umami's documented
          // server-side tracking pattern.
          ...(clientInfo?.ip ? { ip: clientInfo.ip } : {}),
          ...(clientInfo?.userAgent ? { userAgent: clientInfo.userAgent } : {}),
        },
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({ status: res.status }));
      logger.warn("Umami event failed", { event: eventName, status: res.status, data });
    } else {
      logger.info("Umami event sent", { event: eventName, url });
    }
  } catch (err) {
    logger.warn("Umami event error", { event: eventName, err });
  }
}

export function trackEventAfterRequest(
  eventName: string,
  url: string,
  headers: RequestHeaders,
): void {
  after(() => trackEvent(eventName, url, getClientInfo(headers)));
}
