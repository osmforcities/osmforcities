import type { Metadata } from "next";
import type { Locale } from "@/i18n/routing";
import { DEFAULT_SEO, getLocalizedMetadata } from "@/lib/metadata";
import { Suspense, cache, type ComponentProps, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { transformDataset } from "@/lib/dataset/transform";
import { DatasetInteractiveSection } from "@/components/dataset/dataset-interactive-section";
import { DatasetNoMapPage } from "@/components/ui/dataset-no-map-page";
import { SaveAndNotifyButton } from "@/components/dataset/save-and-notify-button";
import { NotifyWhenReadyButton } from "@/components/dataset/notify-when-ready-button";
import { WithFollowHint } from "@/components/dataset/follow-hint";
import { tilerEnabled } from "@/lib/tiler/client";
import { retryFailedBake } from "@/lib/tiler/submit";
import {
  datasetScreen,
  isCountScreen,
  isWaitScreen,
  SCREEN_SELECT,
} from "@/lib/dataset-screen";
import {
  createsDatasetSignedOut,
  isNoIndexDataset,
  showsDatasetSignedOut,
} from "@/lib/public-datasets";
import { getOrCreateDataset } from "@/lib/dataset-operations";
import { humanCheckSiteKey } from "@/lib/human-check";
import { withTilesState } from "@/schemas/dataset";
import { resumeCountProbeIfDue } from "@/lib/dataset-count-probe";
import { getAreaDetails } from "@/lib/area-details";
import { AreaSignInPage } from "@/components/area/area-sign-in-page";
import { resolveAreaName } from "@/lib/area-name";
import {
  isValidTemplateIdentifier,
  resolveTemplate,
} from "@/lib/template-resolver";
import {
  resolveTemplateForLocale,
  shownDescription,
} from "@/lib/template-locale";
import { categoryPagePath } from "@/lib/template-topics";
import type { Area } from "@/types/area";
import { TemplateSummary } from "@/components/dataset/template-summary";
import { DatasetTimestamps } from "@/components/dataset/dataset-timestamps";
import { fillAreaQuery } from "@/lib/overpass/area-query";
import { DatasetWaitPage } from "@/components/dataset/dataset-wait-page";
import {
  TemplateNotFoundError,
  AreaNotFoundError,
  DatasetCreationError,
  DatasetTooLargeState,
} from "@/components/ui/dataset-error-states";
import { DatasetUpsellPage } from "@/components/dataset/dataset-upsell-page";
import { SignedOutDatasetCreate } from "@/components/dataset/signed-out-dataset-create";
import { getTemplateIcon } from "@/lib/category-icons";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { TrackView } from "@/components/analytics/track-view";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { getAreaBoundary } from "@/lib/area-boundary";
import { MAX_SAVES_PER_USER } from "@/lib/constants";
import { getSaveLimit } from "@/lib/save-limit";
import { getDatasetPath } from "@/lib/urls";
import { StructuredData } from "@/components/structured-data";
import { datasetStructuredData } from "@/lib/dataset-structured-data";

export const revalidate = 3600;

// One lookup per request, shared by the page and its metadata
const resolveTemplateOnce = cache(resolveTemplate);
const findActiveDatasetOnce = cache(async (areaId: number, templateId: string) => {
  const row = await prisma.dataset.findFirst({
    where: { areaId, templateId, isActive: true },
    select: { isFeatured: true, ...SCREEN_SELECT },
  });
  return row && withTilesState(row);
});

type DatasetPageProps = {
  params: Promise<{
    areaId: string;
    templateId: string;
  }>;
};

export default async function DatasetPage({ params }: DatasetPageProps) {
  const { areaId, templateId } = await params;

  const osmRelationId = parseInt(areaId, 10);
  if (isNaN(osmRelationId) || osmRelationId <= 0) {
    notFound();
  }

  if (!isValidTemplateIdentifier(templateId)) {
    return <TemplateNotFoundError templateId={templateId} />;
  }

  const locale = await getLocale();
  const [session, template, areaInfo] = await Promise.all([
    auth(),
    resolveTemplateOnce(templateId),
    getAreaDetails(osmRelationId, locale),
  ]);

  if (!template) {
    return <TemplateNotFoundError templateId={templateId} />;
  }

  // Without a replacement, a retired template still shows "not found" further down
  if (template.deprecatesAt && template.replacedById) {
    redirect({ href: `/area/${osmRelationId}/dataset/${template.replacedById}`, locale });
  }

  // Known before the dataset exists, so every stage can name and describe it
  const localized = resolveTemplateForLocale(template, locale);
  const templateName = localized.name;
  const categoryHref = categoryPagePath(osmRelationId, template.category);
  const areaName = areaInfo
    ? resolveAreaName(areaInfo, locale)
    : String(osmRelationId);
  const summaryProps: ComponentProps<typeof TemplateSummary> = {
    description: shownDescription(localized),
    query: fillAreaQuery(template.overpassQuery, osmRelationId),
    category: template.category,
    areaName,
    categoryHref,
  };
  const summary = <TemplateSummary {...summaryProps} />;
  const t = await getTranslations("DatasetPage");
  const fallbackPage = (
    <DatasetNoMapPage
      areaId={osmRelationId}
      categoryHref={categoryHref}
      title={t("datasetInArea", { dataset: templateName, area: areaName })}
      summary={summary}
    />
  );

  const existing = await findActiveDatasetOnce(osmRelationId, template.id);
  const countingWaitPage = (notify: ReactNode) => (
    <DatasetWaitPage
      mood="counting"
      templateName={templateName}
      areaName={areaName}
      categoryHref={categoryHref}
      summary={summary}
      areaId={osmRelationId}
      notify={notify}
    />
  );

  const view = (
    <AreaTemplateDatasetView
      areaId={osmRelationId}
      categoryHref={categoryHref}
      templateId={templateId}
      templateName={templateName}
      summaryProps={summaryProps}
      areaInfo={areaInfo}
      areaName={areaName}
      locale={locale}
      session={session}
    />
  );

  if (!session?.user) {
    if (!areaInfo) {
      return <AreaSignInPage />;
    }

    // No Suspense: a streamed view stays hidden from readers without JavaScript
    if (showsDatasetSignedOut(existing)) {
      return view;
    }

    const signInPage = (
      <>
        <TrackView
          event={ANALYTICS_EVENTS.DATASET_UPSELL_VIEW}
          url={`/area/${areaId}/dataset/${encodeURIComponent(templateId)}/upsell`}
        />
        <DatasetUpsellPage
          title={t("datasetInArea", { dataset: templateName, area: areaName })}
          description={summaryProps.description}
          icon={getTemplateIcon(template.id, template.category?.slug ?? "other")}
          areaName={areaName}
          areaId={areaId}
          returnTo={getDatasetPath({ locale, areaId: osmRelationId, templateId })}
        />
      </>
    );

    const siteKey = humanCheckSiteKey();
    if (siteKey && createsDatasetSignedOut(existing)) {
      return (
        <SignedOutDatasetCreate
          areaId={osmRelationId}
          templateId={templateId}
          humanCheckSiteKey={siteKey}
          signInPage={signInPage}
          waitPage={countingWaitPage(<NotifyWhenReadyButton offer="ready" signedOut />)}
        />
      );
    }

    return signInPage;
  }

  const willStartCounting = !existing && tilerEnabled();
  return (
    <Suspense
      fallback={
        willStartCounting
          ? // Disabled, it keeps the screen from shifting when the real one arrives
            countingWaitPage(<NotifyWhenReadyButton offer="ready" disabled />)
          : fallbackPage
      }
    >
      {view}
    </Suspense>
  );
}

async function AreaTemplateDatasetView({
  areaId,
  categoryHref,
  templateId,
  templateName,
  summaryProps,
  areaInfo,
  areaName: fallbackAreaName,
  locale,
  session,
}: {
  areaId: number;
  categoryHref: string;
  templateId: string;
  templateName: string;
  summaryProps: ComponentProps<typeof TemplateSummary>;
  areaInfo: Area | null;
  /** Shown on failure screens, before any dataset row can name the area */
  areaName: string;
  locale: string;
  session: Awaited<ReturnType<typeof auth>> | null;
}) {
  const summary = <TemplateSummary {...summaryProps} />;
  const signedIn = !!session?.user;
  try {
    const result = await getOrCreateDataset(areaId, templateId, locale, {
      visit: signedIn ? "signedIn" : "signedOut",
    });

    // Check if current user has saved this dataset, and total save count for quota UI
    let isSaved = false;
    let notifyRequested = false;
    let savedCount = 0;
    let saveLimit = MAX_SAVES_PER_USER;
    if (session?.user?.id) {
      const [saveRecord, count, userSaveLimit] = await Promise.all([
        prisma.datasetSave.findUnique({
          where: {
            userId_datasetId: {
              userId: session.user.id,
              datasetId: result.dataset.id,
            },
          },
        }),
        prisma.datasetSave.count({ where: { userId: session.user.id } }),
        getSaveLimit(session.user.id),
      ]);
      isSaved = !!saveRecord;
      notifyRequested = !!saveRecord?.notifyWhenReady;
      savedCount = count;
      saveLimit = userSaveLimit;
    }

    // No detail-view tracker: the flip to the map remounts the page and would
    // count the view twice
    let row = withTilesState(result.dataset);
    let screen = datasetScreen(row);
    const notify = (offer: "ready" | "available" | "mapped") =>
      session?.user ? (
        <SaveAndNotifyButton
          datasetId={row.id}
          saved={isSaved}
          notify={notifyRequested}
          offer={offer}
        />
      ) : (
        <NotifyWhenReadyButton offer={offer} signedOut />
      );
    if (screen !== "map" && screen !== "empty") {
      const isLaterSignedInVisit = signedIn && !result.wasCreated;
      if (isLaterSignedInVisit) {
        row = { ...row, ...(await retryFailedBake(row)) };
        screen = datasetScreen(row);
      }
      if (isCountScreen(screen)) {
        screen = (await resumeCountProbeIfDue(row)) ? "counting" : "countFailed";
      }
      if (screen === "tooLarge") {
        return (
          <DatasetTooLargeState
            templateName={templateName}
            areaName={fallbackAreaName}
            categoryHref={categoryHref}
            summary={<TemplateSummary {...summaryProps} timestamps={null} />}
            areaId={areaId}
            notify={notify("available")}
            following={isSaved}
          />
        );
      }
      if (isWaitScreen(screen)) return (
        <DatasetWaitPage
          datasetId={row.id}
          mood={screen}
          templateName={templateName}
          areaName={fallbackAreaName}
          categoryHref={categoryHref}
          summary={summary}
          areaId={areaId}
          notify={notify("ready")}
          following={isSaved}
        />
      );
    }

    const dataset = transformDataset(result.dataset, session?.user || null, locale, { isSaved, skipTemplateResolution: true });

    const trackDetailView = (
      <TrackView
        event={ANALYTICS_EVENTS.DATASET_DETAIL_VIEW}
        url={`/area/${areaId}/dataset/${encodeURIComponent(templateId)}/view`}
        data={{ signedIn }}
      />
    );

    const areaName = areaInfo
      ? resolveAreaName(areaInfo, locale)
      : resolveAreaName(dataset.area, locale);

    // Empty state: dataset has no features in this area.
    if (screen === "empty") {
      const datasetT = await getTranslations("DatasetPage");
      // The mail is sent only by a bake, so no tiler means no offer.
      const offersFollow = tilerEnabled();
      const emptyDescription = datasetT("emptyDescription");
      return (
        <>
          {trackDetailView}
          <DatasetNoMapPage
            categoryHref={categoryHref}
            areaId={areaId}
            summary={
              <TemplateSummary
                {...summaryProps}
                timestamps={
                  <DatasetTimestamps
                    dataset={dataset}
                    lastChecked={dataset.lastChecked}
                  />
                }
              />
            }
            title={datasetT("datasetInArea", {
              dataset: dataset.template.name,
              area: areaName,
            })}
            lead={datasetT("stateNoData")}
            description={
              offersFollow ? (
                <WithFollowHint text={emptyDescription} offer="mapped" />
              ) : (
                emptyDescription
              )
            }
            action={offersFollow && notify("mapped")}
            following={isSaved}
          />
        </>
      );
    }

    const [boundary, t] = await Promise.all([
      getAreaBoundary(areaId),
      getTranslations("DatasetPage"),
    ]);

    return (
      <div className="bg-gray-50 lg:h-[calc(100dvh_-_var(--nav-height))] lg:flex lg:overflow-hidden">
        {trackDetailView}
        <StructuredData
          schema={datasetStructuredData({
            dataset,
            name: t("datasetInArea", { dataset: dataset.template.name, area: areaName }),
            description: summaryProps.description,
            url: `${DEFAULT_SEO.siteUrl}${getDatasetPath({ locale, areaId, templateId })}`,
            locale,
            areaName,
          })}
        />
        <DatasetInteractiveSection dataset={dataset} boundary={boundary} areaName={areaName} categoryHref={categoryHref} query={summaryProps.query} savedCount={savedCount} saveLimit={saveLimit} />
      </div>
    );
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.startsWith("Template not found:")) {
        return <TemplateNotFoundError templateId={templateId} />;
      }

      if (error.message.startsWith("Area not found:")) {
        return <AreaNotFoundError areaId={areaId.toString()} />;
      }

      // Signed-out view raced a dataset deactivation
      if (error.message.startsWith("Dataset not found:")) {
        notFound();
      }

      if (error.message.includes("Template is not active:")) {
        return <TemplateNotFoundError templateId={templateId} />;
      }

      if (error.message.includes("Template is deprecated:")) {
        return <TemplateNotFoundError templateId={templateId} />;
      }

      return (
        <DatasetCreationError
          areaName={undefined}
          templateName={undefined}
        />
      );
    }

    throw error;
  }
}

export async function generateMetadata({ params }: DatasetPageProps): Promise<Metadata> {
  const { areaId, templateId } = await params;
  const osmRelationId = parseInt(areaId, 10);
  if (isNaN(osmRelationId) || osmRelationId <= 0 || !isValidTemplateIdentifier(templateId)) {
    return {};
  }

  const locale = await getLocale();
  const [template, areaInfo, t, seo] = await Promise.all([
    // The layout defaults stand in for a page that can't be named
    resolveTemplateOnce(templateId).catch(() => null),
    getAreaDetails(osmRelationId, locale),
    getTranslations("DatasetPage"),
    getTranslations("SEO"),
  ]);
  if (!areaInfo) return { robots: { index: false } };
  if (!template?.isActive || template.deprecatesAt) return {};

  const localized = resolveTemplateForLocale(template, locale);
  const names = { dataset: localized.name, area: resolveAreaName(areaInfo, locale) };
  const existing = await findActiveDatasetOnce(osmRelationId, template.id);
  return getLocalizedMetadata(locale as Locale, {
    title: seo("dataset.title", { template: names.dataset, area: names.area }),
    description: t("metaDescription", {
      ...names,
      description: shownDescription(localized) ?? "",
    }).trim(),
    path: `/area/${osmRelationId}/dataset/${templateId}`,
    noIndex: isNoIndexDataset(existing),
  });
}
