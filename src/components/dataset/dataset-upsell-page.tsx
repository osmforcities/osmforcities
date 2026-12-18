import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/ui/page-shell";
import { InfoCard } from "@/components/ui/info-card";

interface DatasetUpsellPageProps {
  title: string;
  description: string | null;
  icon: ReactNode;
  areaName: string;
  areaId: string;
  returnTo: string;
}

export function DatasetUpsellPage({
  title,
  description,
  icon,
  areaName,
  areaId,
  returnTo,
}: DatasetUpsellPageProps) {
  const t = useTranslations("DatasetUpsell");

  return (
    <PageShell placement="center" className="flex-col gap-6 px-4 py-8">
      <InfoCard className="flex w-full max-w-md flex-col items-center text-center">
        <span className="mb-4 flex size-14 items-center justify-center rounded-xl bg-olive-100 text-olive-600 [&_svg]:size-8">
          {icon}
        </span>
        <h1 className="text-2xl font-semibold leading-tight text-balance text-gray-900">
          {title}
        </h1>
        {description && (
          <p
            className="mt-1 text-sm text-balance text-gray-600"
            data-testid="dataset-template-description"
          >
            {description}
          </p>
        )}

        <Button asChild variant="primary" size="lg" className="mt-6 w-full">
          <Link href={{ pathname: "/enter", query: { returnTo } }}>{t("signInToView")}</Link>
        </Button>
        <p className="mt-2 text-xs text-gray-500">{t("noPassword")}</p>
      </InfoCard>

      <Link
        href={`/area/${areaId}`}
        className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 hover:underline transition-colors"
      >
        {t("browseArea", { area: areaName })}
        <ArrowRight className="size-3.5 flex-shrink-0 rtl:-scale-x-100" aria-hidden />
      </Link>
    </PageShell>
  );
}
