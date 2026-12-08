"use client";

import Script from "next/script";
import { createFirstInteractionGate } from "@/lib/analytics/first-interaction-gate";

const BEFORE_SEND = "umamiBeforeSend";
const UMAMI_URL = process.env.NEXT_PUBLIC_UMAMI_URL;
const UMAMI_WEBSITE_ID = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
const umamiEnabled = Boolean(UMAMI_URL && UMAMI_WEBSITE_ID);

declare global {
  interface Window {
    [BEFORE_SEND]?: <T>(type: string, payload: T) => Promise<T>;
  }
}

// Set at module load so the handler exists before the tracker's first send.
if (umamiEnabled && typeof window !== "undefined" && !window[BEFORE_SEND]) {
  const holdUntilFirstInteraction = createFirstInteractionGate(window);
  window[BEFORE_SEND] = (_type, payload) => holdUntilFirstInteraction(payload);
}

export function UmamiScript() {
  if (!umamiEnabled) return null;

  return (
    <Script
      src={`${UMAMI_URL}/script.js`}
      data-website-id={UMAMI_WEBSITE_ID}
      data-before-send={BEFORE_SEND}
      strategy="afterInteractive"
    />
  );
}
