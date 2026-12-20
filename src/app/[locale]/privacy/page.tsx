import type { ReactNode } from "react";
import { Metadata } from "next";
import { Locale } from "next-intl";
import {
  getFormatter,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import MdxLayout from "@/components/mdx-layout";
import {
  CONTACT_FORM_URL,
  GITHUB_REPO_URL,
  VITOR_GITHUB_URL,
} from "@/lib/constants";
import { getLocalizedMetadata } from "@/lib/metadata";

export const dynamic = "force-dynamic";

const LAST_UPDATED = new Date(Date.UTC(2026, 11, 20, 12));

const UMAMI_URL = "https://umami.is";

const RECIPIENTS = [
  ["hetzner", "https://www.hetzner.com/legal/privacy-policy/"],
  ["cloudflare", "https://www.cloudflare.com/privacypolicy/"],
  ["postmark", "https://www.activecampaign.com/legal/privacy-policy"],
  ["google", "https://policies.google.com/privacy"],
  ["openfreemap", "https://openfreemap.org/privacy/"],
  ["turnstile", "https://www.cloudflare.com/turnstile-privacy-policy/"],
  ["nominatim", "https://osmfoundation.org/wiki/Privacy_Policy"],
  ["wikimedia", "https://foundation.wikimedia.org/wiki/Policy:Privacy_policy"],
] as const;

const COLLECTED = [
  "account",
  "reports",
  "session",
  "language",
  "lastEmail",
  "logs",
  "usage",
] as const;

const RETENTION = ["account", "token", "logs", "usage"] as const;

const RIGHTS = [
  "access",
  "rectification",
  "erasure",
  "restriction",
  "portability",
  "withdraw",
] as const;

const externalLink = (href: string) => {
  const ExternalLink = (chunks: ReactNode) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {chunks}
    </a>
  );
  return ExternalLink;
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("SEO");

  return getLocalizedMetadata(locale, {
    title: t("privacy.title"),
    description: t("privacy.description"),
    path: "/privacy",
  });
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await auth();
  const t = await getTranslations("PrivacyPage");
  const tDataset = await getTranslations("DatasetList");
  const format = await getFormatter();

  return (
    <div className="min-h-screen bg-white dark:bg-black">
      <div className="container mx-auto px-4 py-8 pb-32">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center gap-4 mb-8">
            <Button variant="ghost" size="sm" asChild>
              <Link
                href={session?.user ? "/dashboard" : "/"}
                className="flex items-center gap-2"
              >
                <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
                {tDataset("backToHome")}
              </Link>
            </Button>
          </div>

          <MdxLayout>
            <h1>{t("title")}</h1>
            <p>
              {t("lastUpdated", {
                date: format.dateTime(LAST_UPDATED, { dateStyle: "long" }),
              })}
            </p>
            <p>{t("intro")}</p>

            <h2>{t("controllerTitle")}</h2>
            <p>
              {t.rich("controller", {
                maintainer: externalLink(VITOR_GITHUB_URL),
              })}
            </p>

            <h2>{t("collectedTitle")}</h2>
            <ul>
              {COLLECTED.map((key) => (
                <li key={key}>
                  {t.rich(`collected.${key}`, {
                    umami: externalLink(UMAMI_URL),
                  })}
                </li>
              ))}
            </ul>

            <h2>{t("retentionTitle")}</h2>
            <ul>
              {RETENTION.map((key) => (
                <li key={key}>{t(`retention.${key}`)}</li>
              ))}
            </ul>

            <h2>{t("recipientsTitle")}</h2>
            <p>{t("recipientsIntro")}</p>
            <ul>
              {RECIPIENTS.map(([key, url]) => (
                <li key={key}>
                  {t.rich(`recipients.${key}`, { link: externalLink(url) })}
                </li>
              ))}
            </ul>

            <h2>{t("rightsTitle")}</h2>
            <ul>
              {RIGHTS.map((key) => (
                <li key={key}>{t(`rights.${key}`)}</li>
              ))}
            </ul>
            <p>{t("complaint")}</p>

            <h2>{t("requestsTitle")}</h2>
            <p>
              {t.rich("requests", { contact: externalLink(CONTACT_FORM_URL) })}
            </p>

            <h2>{t("changesTitle")}</h2>
            <p>
              {t.rich("changes", { repo: externalLink(GITHUB_REPO_URL) })}
            </p>
          </MdxLayout>
        </div>
      </div>
    </div>
  );
}
