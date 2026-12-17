"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { InfoCard } from "@/components/ui/info-card";
import { PageShell } from "@/components/ui/page-shell";

export function AreaSignInPage() {
  const t = useTranslations("AreaSignIn");
  const returnTo = `/${useLocale()}${usePathname()}`;

  return (
    <PageShell placement="top">
      <div className="w-full max-w-md mx-auto">
        <InfoCard>
          <h1 className="text-xl font-medium text-gray-900 mb-4">{t("title")}</h1>
          <p className="text-gray-600 mb-8">{t("description")}</p>
          <Button variant="primary" size="lg" asChild className="w-full">
            <Link href={{ pathname: "/enter", query: { returnTo } }}>
              {t("continueWithEmail")}
            </Link>
          </Button>
        </InfoCard>
      </div>
    </PageShell>
  );
}
