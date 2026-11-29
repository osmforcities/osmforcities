"use client";

import { useTranslations, useLocale } from "next-intl";
import { GridList, GridListItem } from "react-aria-components";
import { Card, CardHeader, CardFooter } from "@/components/ui/card";
import { getTemplateIcon } from "@/lib/category-icons";
import { resolveDatasetAreaName } from "@/lib/area-name";
import { QuotaIndicator } from "@/components/dashboard/quota-indicator";
import { useCategoryLabel } from "@/lib/category-label";
import { isFailedScreen, type DatasetScreen } from "@/lib/dataset-screen";

type Dataset = {
  id: string;
  cityName: string;
  isActive: boolean;
  dataCount: number;
  screen: DatasetScreen;
  template: {
    id: string;
    name: string;
    category: { slug: string };
  };
  area: {
    id: number;
    name: string;
    names?: unknown;
    countryCode: string | null;
  };
  _count?: {
    savedBy: number;
  };
};

type DashboardGridProps = {
  datasets: Dataset[];
  saveLimit: number;
};

/**
 * Client-side grid component for displaying saved datasets
 * @param datasets - Array of dataset objects to display
 * @example
 * <DashboardGrid datasets={savedDatasets} />
 */
export function DashboardGrid({ datasets, saveLimit }: DashboardGridProps) {
  const t = useTranslations("TabLayout");
  const categoryLabel = useCategoryLabel();
  const locale = useLocale();

  if (datasets.length === 0) {
    return (
      <div className="space-y-6">
        <QuotaIndicator used={0} limit={saveLimit} />
        <div
          className="text-center py-12"
          data-testid="dashboard-empty-state"
        >
          <div className="flex flex-col items-center justify-center">
            <div className="w-16 h-16 text-gray-300 mb-4">
              <svg
                className="w-full h-full"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                />
              </svg>
            </div>
            <h3
              className="text-xl font-semibold text-gray-900 mb-2"
              data-testid="dashboard-empty-state-title"
            >
              {t("noSavedDatasetsTitle")}
            </h3>
            <p
              className="text-gray-600 max-w-md"
              data-testid="dashboard-empty-state-description"
            >
              {t("noSavedDatasetsDescription")}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <QuotaIndicator used={datasets.length} limit={saveLimit} />

      <GridList
        items={datasets}
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        data-testid="saved-datasets-grid"
        aria-label={t("savedDatasetsGridLabel")}
      >
        {(dataset) => {
          const areaName = resolveDatasetAreaName(dataset, locale);
          return (
          <GridListItem key={dataset.id} className="group h-full">
            <Card
              href={`/area/${dataset.area.id}/dataset/${dataset.template.id}`}
              description={`${dataset.template.category.slug} dataset for ${areaName}`}
            >
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-olive-100 text-olive-600 rounded-lg">
                    {getTemplateIcon(dataset.template.id, dataset.template.category.slug)}
                  </div>
                  <div className="flex-1">
                    <h3 className="font-semibold text-gray-900 group-hover:text-olive-700">
                      {dataset.template.name}
                    </h3>
                    <p className="text-sm text-gray-500">
                      {areaName}
                      {dataset.area.countryCode &&
                        ` (${dataset.area.countryCode})`}
                    </p>
                  </div>
                </div>
              </CardHeader>

              <CardFooter>
                <div className="flex flex-wrap gap-2 w-full">
                  <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-gray-100 text-gray-700">
                    {categoryLabel(dataset.template.category.slug)}
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-medium ${
                      dataset.isActive
                        ? "bg-green-100 text-green-700"
                        : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {dataset.isActive ? t("active") : t("inactive")}
                  </span>
                  {dataset._count && dataset._count.savedBy > 0 && (
                    <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-blue-100 text-blue-700">
                      {t("saveCount", { count: dataset._count.savedBy })}
                    </span>
                  )}
                  {(dataset.screen === "counting" || dataset.screen === "baking") && (
                    <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-yellow-100 text-yellow-700">
                      {t("tilesProcessing")}
                    </span>
                  )}
                  {isFailedScreen(dataset.screen) && (
                    <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-orange-100 text-orange-700">
                      {t("tilesFailed")}
                    </span>
                  )}
                </div>
              </CardFooter>
            </Card>
          </GridListItem>
          );
        }}
      </GridList>
    </div>
  );
}
