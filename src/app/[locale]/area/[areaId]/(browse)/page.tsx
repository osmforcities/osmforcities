import { getLocale } from "next-intl/server";
import { DatasetCards } from "@/components/area/dataset-cards";
import { getActiveTemplates } from "@/lib/area-templates";
import { listCommonTemplates } from "@/lib/template-topics";

export const revalidate = 3600;

type AreaHubPageProps = {
  params: Promise<{ areaId: string }>;
};

export default async function AreaHubPage({ params }: AreaHubPageProps) {
  const { areaId } = await params;
  const locale = await getLocale();
  const templates = await getActiveTemplates(locale);

  return <DatasetCards templates={listCommonTemplates(templates)} areaId={areaId} />;
}
