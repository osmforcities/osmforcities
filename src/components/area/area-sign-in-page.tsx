"use client";

import { useLocale, useTranslations } from "next-intl";
import { MapPin } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { InfoCard } from "@/components/ui/info-card";
import { PageShell } from "@/components/ui/page-shell";

export function AreaSignInPage() {
  const t = useTranslations("AreaSignIn");
  const returnTo = `/${useLocale()}${usePathname()}`;

  return (
    <PageShell placement="center" className="flex-col gap-6 px-4 py-8">
      <InfoCard className="flex w-full max-w-md flex-col items-center text-center">
        <span className="mb-4 flex size-14 items-center justify-center rounded-xl bg-olive-100 text-olive-600 [&_svg]:size-8">
          <MapPin aria-hidden />
        </span>
        <h1 className="text-2xl font-semibold leading-tight text-balance text-gray-900">
          {t("title")}
        </h1>
        <p className="mt-1 text-sm text-balance text-gray-600">{t("description")}</p>
        <Button asChild variant="primary" size="lg" className="mt-6 w-full">
          <Link href={{ pathname: "/enter", query: { returnTo } }}>
            {t("continueWithEmail")}
          </Link>
        </Button>
      </InfoCard>
    </PageShell>
  );
}
