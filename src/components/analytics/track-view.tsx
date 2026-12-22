"use client";

import { useEffect, useRef } from "react";
import type { AnalyticsEvent } from "@/lib/analytics/events";

type UmamiTracker = {
  track: (
    eventOrFn:
      | string
      | ((props: Record<string, unknown>) => Record<string, unknown>),
    data?: Record<string, unknown>,
  ) => void;
};

declare global {
  interface Window {
    umami?: UmamiTracker;
  }
}

export const RETRY_INTERVAL_MS = 500;
export const MAX_WAIT_MS = 10_000;

// Exported for unit tests (unit project is node-env, so the React wrapper
// itself is exercised in the browser, not vitest). Returns a cleanup that
// stops polling; calls onFired only when the event was actually sent.
export function startTrackViewEvent(
  event: string,
  { path, data }: { path?: string[]; data?: EventData },
  onFired: () => void,
): () => void {
  const fire = () => {
    if (!window.umami) return false;
    window.umami.track((props) => ({
      ...props,
      name: event,
      ...(path && { url: `/${path.join("/")}` }),
      ...(data && { data }),
    }));
    return true;
  };

  if (fire()) {
    onFired();
    return () => {};
  }

  const deadline = Date.now() + MAX_WAIT_MS;
  const timer = setInterval(() => {
    if (fire()) {
      onFired();
      clearInterval(timer);
      return;
    }
    if (Date.now() > deadline) {
      console.warn(`TrackView: gave up waiting for umami to load ("${event}")`);
      clearInterval(timer);
    }
  }, RETRY_INTERVAL_MS);

  return () => clearInterval(timer);
}

type EventData = Record<string, string | number | boolean>;

type TrackViewProps = {
  event: AnalyticsEvent;
  /**
   * Virtual URL recorded with the event, as segments (defaults to the current page URL).
   * Search engines crawl any joined path they find in the page source.
   */
  path?: string[];
  data?: EventData;
};

/**
 * Fires a view event through the Umami browser script. Client-side on purpose:
 * scrapers fetch HTML without running JS, so view events share page-view
 * semantics instead of counting every bot hit (see dataset_upsell_view skew).
 * The script loads afterInteractive, so poll briefly until window.umami exists.
 */
export function TrackView({ event, path, data }: TrackViewProps) {
  const lastFiredKey = useRef<string | null>(null);
  const pathKey = path?.join("/") ?? "";
  const dataKey = data && JSON.stringify(data);

  useEffect(() => {
    // Navigation can reuse this instance for a new view; StrictMode re-runs must not resend
    const key = `${event}:${pathKey}:${dataKey ?? ""}`;
    if (lastFiredKey.current === key) return;
    return startTrackViewEvent(event, { path, data }, () => {
      lastFiredKey.current = key;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the keys stand in for path and data, new objects each render
  }, [event, pathKey, dataKey]);

  return null;
}
