/**
 * Dashboard page - shows saved datasets for authenticated users
 * Redirects to /enter if not authenticated
 */

import { Metadata } from "next";
import { auth } from "@/auth";
import { redirect } from "@/i18n/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { prisma } from "@/lib/db";
import { DashboardGrid } from "@/components/dashboard/dashboard-grid";
import { DashboardTabs } from "@/components/dashboard/dashboard-tabs";
import { TrackView } from "@/components/analytics/track-view";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { getSaveLimit } from "@/lib/save-limit";
import { datasetScreen, tilesBadge, SCREEN_SELECT } from "@/lib/dataset-screen";
import { withTilesState } from "@/schemas/dataset";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Watched");
  return { title: t("metaTitle"), description: t("metaDescription") };
}

async function getSavedDatasets(userId: string) {
  const savedDatasets = await prisma.datasetSave.findMany({
    where: { userId },
    select: {
      dataset: {
        select: {
          ...SCREEN_SELECT,
          id: true,
          cityName: true,
          isActive: true,
          template: {
            select: { id: true, name: true, category: { select: { slug: true } } },
          },
          area: {
            select: { id: true, name: true, names: true, countryCode: true },
          },
          _count: {
            select: { savedBy: true },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return savedDatasets.map(({ dataset }) => ({
    ...dataset,
    tilesBadge: tilesBadge(datasetScreen(withTilesState(dataset))),
  }));
}

export default async function Dashboard() {
  const session = await auth();
  const user = session?.user || null;
  const locale = await getLocale();

  if (!user) {
    redirect({ href: "/enter", locale });
  }

  const tabT = await getTranslations("TabLayout");
  const [savedDatasets, saveLimit] = await Promise.all([
    getSavedDatasets(user.id),
    getSaveLimit(user.id),
  ]);

  return (
    <div className="min-h-screen bg-white dark:bg-black">
      <TrackView event={ANALYTICS_EVENTS.SAVED_DATASETS_VIEW} path={["datasets", "saved", "view"]} />
      <div className="container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto space-y-8">
          <div>
            <h1
              className="text-3xl font-bold text-black dark:text-white"
              data-testid="dashboard-welcome-message"
            >
              {tabT("welcomeBack", { name: user.name || user.email })}
            </h1>
            <p
              className="text-gray-600 dark:text-gray-400 mt-1"
              data-testid="dashboard-subtitle"
            >
              {tabT("manageDatasetsSubtitle")}
            </p>
          </div>

          <DashboardTabs
            isAdmin={user.isAdmin}
            context="dashboard"
            activeTab="saved"
          />

          <div className="bg-white rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-8">
            <DashboardGrid datasets={savedDatasets} saveLimit={saveLimit} />
          </div>
        </div>
      </div>
    </div>
  );
}
