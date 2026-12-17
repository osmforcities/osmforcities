import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/ui/page-shell";
import { InfoCard } from "@/components/ui/info-card";

interface DatasetUpsellPageProps {
  datasetName: string;
  areaName: string;
  areaId: string;
  returnTo: string;
  summary: ReactNode;
}

export function DatasetUpsellPage({
  datasetName,
  areaName,
  areaId,
  returnTo,
  summary,
}: DatasetUpsellPageProps) {
  const t = useTranslations("DatasetUpsell");
  const tDataset = useTranslations("DatasetPage");

  return (
    <PageShell placement="top">
      <div className="w-full max-w-md mx-auto">
        <Link
          href={`/area/${areaId}`}
          className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900 transition-colors mb-8"
        >
          <ArrowLeft size={16} className="rtl:-scale-x-100" />
          {t("back")}
        </Link>

        <InfoCard>
          <h1 className="text-xl font-medium text-gray-900">
            {tDataset("datasetInArea", { dataset: datasetName, area: areaName })}
          </h1>
          {summary}

          <p className="mt-6 mb-4 border-t border-gray-200 pt-6 text-gray-600">
            {t("signInToView")}
          </p>

          <Link
            href={{ pathname: "/enter", query: { returnTo } }}
            className="w-full">
            <Button variant="primary" size="lg" className="w-full">
              {t("continueWithEmail")}
            </Button>
          </Link>
        </InfoCard>
      </div>
    </PageShell>
  );
}
