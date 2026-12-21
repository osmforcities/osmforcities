import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { DatasetCards } from "@/components/area/dataset-cards";
import { getAreaDetails } from "@/lib/area-details";
import { resolveAreaName, resolveAreaTitleName } from "@/lib/area-name";
import { parseAreaIdOrNotFound } from "@/lib/area-route";
import { getActiveTemplates } from "@/lib/area-templates";
import { categoryLabel } from "@/lib/category-label";
import type { MessageResolver } from "@/lib/tag-i18n";
import { getLocalizedMetadata } from "@/lib/metadata";
import type { Locale } from "@/i18n/routing";
import { areaBrowsePath } from "@/lib/template-topics";

export const revalidate = 3600;

type TopicPageProps = {
  params: Promise<{ areaId: string; slug: string; category?: string[] }>;
};

async function shownTemplatesOrNotFound(locale: string, slug: string, category: string[] = []) {
  const [categorySlug, ...rest] = category;
  const templates = await getActiveTemplates(locale);
  const shownTemplates = templates.filter(
    (template) =>
      template.topicSlug === slug && (!categorySlug || template.categorySlug === categorySlug)
  );
  if (shownTemplates.length === 0 || rest.length > 0) notFound();
  return shownTemplates;
}

export async function generateMetadata({ params }: TopicPageProps): Promise<Metadata> {
  const { areaId, slug, category } = await params;
  const categorySlug = category?.[0] === slug ? undefined : category?.[0];
  const osmRelationId = parseAreaIdOrNotFound(areaId);
  const locale = (await getLocale()) as Locale;
  const [areaInfo, t, labelT, seo] = await Promise.all([
    getAreaDetails(osmRelationId, locale),
    getTranslations("AreaPage"),
    getTranslations("CategoryLabel"),
    getTranslations("SEO"),
    // The layout streams first, so an unknown slug stays status 200: it must not claim its own canonical
    shownTemplatesOrNotFound(locale, slug, category),
  ]);
  if (!areaInfo) return {};

  const names = {
    topic: categoryLabel(labelT as unknown as MessageResolver, categorySlug ?? slug),
    area: resolveAreaName(areaInfo, locale),
  };
  return getLocalizedMetadata(locale, {
    title: t("topicMetaTitle", {
      ...names,
      area: resolveAreaTitleName(areaInfo, locale, (values) => seo("areaWithParent", values)),
    }),
    description: t("topicMetaDescription", names),
    path: areaBrowsePath(String(osmRelationId), slug, categorySlug),
  });
}

export default async function TopicPage({ params }: TopicPageProps) {
  const { areaId, slug, category } = await params;
  const shownTemplates = await shownTemplatesOrNotFound(await getLocale(), slug, category);

  return <DatasetCards templates={shownTemplates} areaId={areaId} />;
}
