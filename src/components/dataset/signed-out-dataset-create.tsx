"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";

type SignedOutDatasetCreateProps = {
  areaId: number;
  templateId: string;
  waitPage: ReactNode;
  signInPage: ReactNode;
};

/** Sends the create request from the browser, so rendering the page never creates a Dataset. */
export function SignedOutDatasetCreate({
  areaId,
  templateId,
  waitPage,
  signInPage,
}: SignedOutDatasetCreateProps) {
  const router = useRouter();
  const [refused, setRefused] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    fetch("/api/datasets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ areaId, templateId }),
    })
      .then((response) => {
        if (response.ok) router.refresh();
        else setRefused(true);
      })
      .catch(() => setRefused(true));
  }, [areaId, templateId, router]);

  if (refused) return signInPage;
  return (
    <>
      {waitPage}
      <noscript>{signInPage}</noscript>
    </>
  );
}
