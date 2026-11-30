import { unstable_cache } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { prisma } from "@/lib/db";
import { DATASET_SELECT } from "@/lib/dataset-section-select";
import { processDatasetStats } from "@/lib/dataset-stats";
import { resolveTemplateForLocale } from "@/lib/template-locale";
import { resolveDatasetAreaName } from "@/lib/area-name";
import { getDatasetPath } from "@/lib/urls";
import { featuredHeroWhere, heroTiles } from "@/lib/featured-hero";
import { HeroMap } from "./hero-map";
import { FeaturedDatasetMapClient } from "./featured-dataset-map-client";

const FEATURED_DATASET_SELECT = {
  ...DATASET_SELECT,
  tilesServedJobId: true,
  tilesUpdatedAt: true,
  bbox: true,
  area: {
    select: {
      ...DATASET_SELECT.area.select,
      bounds: true,
      centerLat: true,
      centerLon: true,
    },
  },
  template: {
    select: {
      ...DATASET_SELECT.template.select,
      defaultView: true,
      filterableTags: true,
    },
  },
} as const;

const getFeaturedDatasets = unstable_cache(
  () =>
    prisma.dataset.findMany({
      where: featuredHeroWhere(),
      select: FEATURED_DATASET_SELECT,
    }),
  ["featured-datasets-hero"],
  { revalidate: 300, tags: ["featured-datasets"] }
);

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export async function FeaturedDatasetMap() {
  const datasets = await getFeaturedDatasets();

  if (datasets.length === 0) {
    return <HeroMap />;
  }

  const locale = await getLocale();
  const t = await getTranslations("Home.featuredDataset");

  const dataset = shuffle(datasets)[0];
  const resolvedTemplate = resolveTemplateForLocale(dataset.template, locale);
  const stats = processDatasetStats(dataset, locale);

  return (
    <FeaturedDatasetMapClient
      datasetId={dataset.id}
      areaId={dataset.areaId}
      area={dataset.area}
      title={t("title", {
        template: resolvedTemplate.name,
        city: resolveDatasetAreaName(dataset, locale),
      })}
      category={resolvedTemplate.category?.slug ?? "other"}
      templateId={dataset.templateId}
      defaultView={dataset.template.defaultView}
      filterableTags={dataset.template.filterableTags}
      tiles={heroTiles(dataset)}
      stats={stats}
      href={getDatasetPath({
        locale,
        areaId: dataset.areaId,
        templateId: dataset.templateId,
      })}
    />
  );
}
