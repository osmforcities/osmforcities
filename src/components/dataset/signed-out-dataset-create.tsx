"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";
import { TrackView } from "@/components/analytics/track-view";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";

const TURNSTILE_SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      appearance: "interaction-only";
      callback: (token: string) => void;
      "error-callback": () => void;
      "timeout-callback": () => void;
    }
  ) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let turnstileLoad: Promise<Turnstile> | undefined;

// Proxying or caching the script breaks it: https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  turnstileLoad ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject());
    script.onerror = reject;
    document.head.append(script);
  }).catch((error) => {
    turnstileLoad = undefined;
    throw error;
  });
  return turnstileLoad;
}

type SignedOutDatasetCreateProps = {
  areaId: number;
  templateId: string;
  humanCheckSiteKey: string;
  waitPage: ReactNode;
  signInPage: ReactNode;
};

/** Sends the create request from the browser, so rendering the page never creates a Dataset. */
export function SignedOutDatasetCreate({
  areaId,
  templateId,
  humanCheckSiteKey,
  waitPage,
  signInPage,
}: SignedOutDatasetCreateProps) {
  const router = useRouter();
  const [refusal, setRefusal] = useState<"humanCheck" | "request" | null>(null);
  const humanCheckContainer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let removeWidget: (() => void) | undefined;

    const refuse = (reason: "humanCheck" | "request") => {
      if (!cancelled) setRefusal(reason);
    };

    const create = (token: string) =>
      fetch("/api/datasets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ areaId, templateId, token }),
      })
        .then((response) => {
          if (cancelled) return;
          if (response.ok) router.refresh();
          else refuse("request");
        })
        .catch(() => refuse("request"));

    loadTurnstile()
      .then((turnstile) => {
        if (cancelled) return;
        const widgetId = turnstile.render(humanCheckContainer.current!, {
          sitekey: humanCheckSiteKey,
          appearance: "interaction-only",
          callback: (token) => {
            removeWidget?.();
            if (!cancelled) void create(token);
          },
          "error-callback": failHumanCheck,
          "timeout-callback": failHumanCheck,
        });
        removeWidget = () => {
          removeWidget = undefined;
          turnstile.remove(widgetId);
        };
        function failHumanCheck() {
          removeWidget?.();
          refuse("humanCheck");
        }
      })
      .catch(() => refuse("humanCheck"));

    return () => {
      cancelled = true;
      removeWidget?.();
    };
  }, [areaId, templateId, humanCheckSiteKey, router]);

  if (refusal === "humanCheck") {
    return (
      <>
        <TrackView
          event={ANALYTICS_EVENTS.ANON_CREATE_UNVERIFIED}
          path={["datasets", "create", "unverified"]}
          data={{ inBrowser: true }}
        />
        {signInPage}
      </>
    );
  }
  if (refusal) return signInPage;
  return (
    <>
      {waitPage}
      <div ref={humanCheckContainer} className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center [&>*]:pointer-events-auto" />
      <noscript>{signInPage}</noscript>
    </>
  );
}
