import type { Locale } from "next-intl";

interface DatasetLocation {
  locale: Locale | string;
  areaId: number;
  templateId: string;
}

/** Path to a dataset page. Datasets are keyed by (areaId, templateId), not by id. */
export function getDatasetPath({ locale, areaId, templateId }: DatasetLocation): string {
  return `/${locale}/area/${areaId}/dataset/${templateId}`;
}

/** Absolute dataset URL for contexts without a router (emails, external links). */
export function getDatasetUrl(baseUrl: string, location: DatasetLocation): string {
  return `${baseUrl.replace(/\/+$/, "")}${getDatasetPath(location)}`;
}

export type EmailCampaign = "report" | "map_ready";

/** Tags an app link in an email so the visit counts under its email type. Never add recipient data. */
export function withEmailUtm(url: string, campaign: EmailCampaign): string {
  const tagged = new URL(url);
  tagged.searchParams.set("utm_source", "email");
  tagged.searchParams.set("utm_medium", "email");
  tagged.searchParams.set("utm_campaign", campaign);
  return tagged.toString();
}
