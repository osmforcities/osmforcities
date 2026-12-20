import { prisma } from "@/lib/db";
import { readStats } from "@/lib/dataset-stats";
import { resolveDatasetAreaName } from "@/lib/area-name";
import { resolveTemplateForLocale } from "@/lib/template-locale";
import { getDatasetUrl, withEmailUtm } from "@/lib/urls";
import { escapeHtml, getEmailBaseUrl, getEmailT, type Locale } from "@/lib/email-i18n";
import {
  emailButton,
  emailList,
  emailDirection,
  emailListItem,
  emailParagraph,
  emailPreferencesLine,
  emailIconUrl,
  createEmailLink,
  EMAIL_REMOVED_TEMPLATE_ICON,
  renderEmail,
} from "@/lib/email-layout";
import { DAY_MS } from "@/lib/time";

/** Email with subject line, HTML body, and plain text fallback. */
export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

interface ReportDataset {
  areaId: number;
  templateId: string;
  areaName: string;
  templateName: string;
  lastChanged?: Date;
  changedInPeriod: boolean;
  features: number;
  mappers?: number;
  /** Set once the template left the catalog; the dataset is deleted after it. */
  retiresAt?: Date;
  replacedBy?: { templateId: string; name: string };
}

const MAX_REPORT_ROWS = 5;

async function generateEmailContent(
  datasets: ReportDataset[],
  frequency: "DAILY" | "WEEKLY",
  locale: Locale
): Promise<EmailContent> {
  const t = await getEmailT(locale);
  const baseUrl = getEmailBaseUrl();
  const datasetUrl = (areaId: number, templateId: string) =>
    withEmailUtm(getDatasetUrl(baseUrl, { locale, areaId, templateId }), "report");

  const retiring = datasets.filter((ds) => ds.retiresAt !== undefined);
  const changed = datasets
    .filter((ds) => ds.retiresAt === undefined)
    .toSorted((a, b) => (b.lastChanged?.getTime() ?? 0) - (a.lastChanged?.getTime() ?? 0));
  const changedCount = datasets.filter((ds) => ds.changedInPeriod).length;
  const subject =
    changedCount > 0
      ? t("reportSubjectChanged", { count: changedCount, frequency })
      : t("reportSubjectRetiring", { count: datasets.length });

  const now = new Date();
  const dir = emailDirection(locale);
  const thisYear = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const otherYear = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const formatShortDate = (date: Date) =>
    (date.getUTCFullYear() === now.getUTCFullYear() ? thisYear : otherYear).format(date);
  const formatLongDate = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const retiredWarning = (ds: ReportDataset, template: string) => {
    if (!ds.retiresAt) return undefined;
    // "soon" is the message's select branch for a date already past.
    const date = ds.retiresAt > now ? formatLongDate.format(ds.retiresAt) : "soon";
    const body = ds.replacedBy
      ? t("reportReplacedBody", {
          template,
          replacement: createEmailLink(
            datasetUrl(ds.areaId, ds.replacedBy.templateId),
            escapeHtml(ds.replacedBy.name)
          ),
          date,
        })
      : t("reportRetiredBody", { template, date });
    return { iconUrl: emailIconUrl("glyph-alert"), title: t("reportRetiredTitle"), body };
  };

  // A deletion warning is never capped away
  const shown = [...retiring, ...changed.slice(0, Math.max(0, MAX_REPORT_ROWS - retiring.length))];
  const rows = shown
    .map((ds) => {
      const title = escapeHtml(ds.templateName);
      const stats = [
        ...(ds.lastChanged
          ? [{ iconUrl: emailIconUrl("glyph-calendar"), text: t("reportLastEdit", { date: `<span style="white-space: nowrap;">${formatShortDate(ds.lastChanged)}</span>` }) }]
          : []),
        ...(ds.features > 0
          ? [{ iconUrl: emailIconUrl("glyph-features"), text: t("reportFeatures", { count: ds.features }) }]
          : []),
        ...(ds.mappers ? [{ iconUrl: emailIconUrl("glyph-mappers"), text: t("reportMappers", { count: ds.mappers }) }] : []),
      ];
      return emailListItem({
        // A retired template's page shows "not found" or redirects, and the warning links any replacement.
        link: ds.retiresAt
          ? undefined
          : {
              url: datasetUrl(ds.areaId, ds.templateId),
              action: t("reportOpen"),
            },
        iconUrl: emailIconUrl(ds.retiresAt ? EMAIL_REMOVED_TEMPLATE_ICON : ds.templateId),
        title,
        subtitle: escapeHtml(ds.areaName),
        stats,
        warning: retiredWarning(ds, title),
        dir,
      });
    });

  const hidden = datasets.length - shown.length;
  const body = [
    emailList(rows),
    hidden > 0 ? emailParagraph(t("reportMore", { count: hidden }), { muted: true }) : "",
    emailButton(withEmailUtm(`${baseUrl}/${locale}/dashboard`, "report"), t("reportGoToDashboard")),
  ].join("");

  const timestamp = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date());

  const { html, text } = renderEmail({
    locale,
    brandName: t("brandName"),
    heading: subject,
    body,
    footer: [t("generatedAt", { timestamp }), emailPreferencesLine(t, locale, "report")],
  });

  return { subject, html, text };
}

/** Generates next due user report email. Returns null if no user is due. */
export async function generateNextUserReport(): Promise<{
  userId: string;
  userEmail: string;
  userLanguage: Locale;
  emailContent: EmailContent;
  reportData: {
    reportsFrequency: "DAILY" | "WEEKLY";
    totalDatasets: number;
    publicDatasetsCount: number;
    latestChangeDate: string | null;
  };
} | null> {
  const user = await prisma.user.findFirst({
    where: {
      reportsEnabled: true,
      emailVerified: { not: null },
      savedDatasets: { some: {} },
      OR: [
        { lastReportSent: null },
        {
          AND: [
            { reportsFrequency: "DAILY" },
            {
              lastReportSent: {
                lt: new Date(Date.now() - DAY_MS),
              },
            },
          ],
        },
        {
          AND: [
            { reportsFrequency: "WEEKLY" },
            {
              lastReportSent: {
                lt: new Date(Date.now() - 7 * DAY_MS),
              },
            },
          ],
        },
      ],
    },
    select: {
      id: true,
      email: true,
      reportsFrequency: true,
      language: true,
    },
  });

  if (!user) {
    return null;
  }

  const userLocale = (user.language || "en") as Locale;
  const since = new Date(
    Date.now() - (user.reportsFrequency === "DAILY" ? DAY_MS : 7 * DAY_MS)
  );

  const recentDatasets = await prisma.dataset.findMany({
    where: {
      savedBy: {
        some: {
          userId: user.id,
        },
      },
    },
    select: {
      id: true,
      areaId: true,
      templateId: true,
      cityName: true,
      dataCount: true,
      stats: true,
      area: { select: { name: true, names: true } },
      template: {
        select: {
          name: true,
          description: true,
          deprecatesAt: true,
          translations: {
            select: {
              locale: true,
              name: true,
              description: true,
            },
          },
          replacedBy: {
            select: {
              id: true,
              name: true,
              description: true,
              translations: { select: { locale: true, name: true, description: true } },
            },
          },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const reportDatasets = recentDatasets.flatMap((dataset): ReportDataset[] => {
    const stats = readStats(dataset);
    const parsed = new Date(stats?.mostRecentElement ?? NaN);
    const lastChanged = Number.isNaN(parsed.getTime()) ? undefined : parsed;
    const changedInPeriod = lastChanged !== undefined && lastChanged >= since;
    // The refresh skips retired templates, so a retiring dataset never changes again.
    const isRetiring = dataset.template.deprecatesAt !== null;
    if (!changedInPeriod && !isRetiring) return [];
    return [
      {
        areaId: dataset.areaId,
        templateId: dataset.templateId,
        areaName: resolveDatasetAreaName(dataset, userLocale),
        templateName: resolveTemplateForLocale(dataset.template, userLocale).name,
        lastChanged,
        changedInPeriod,
        features: dataset.dataCount,
        mappers: stats?.editorsCount,
        retiresAt: dataset.template.deprecatesAt ?? undefined,
        replacedBy: dataset.template.replacedBy
          ? {
              templateId: dataset.template.replacedBy.id,
              name: resolveTemplateForLocale(dataset.template.replacedBy, userLocale).name,
            }
          : undefined,
      },
    ];
  });

  // Don't send email if no recent updates, but DO update lastReportSent
  // Note: Users with no watched datasets are excluded by the query filter
  if (reportDatasets.length === 0) {
    await prisma.user.update({
      where: { id: user.id },
      data: { lastReportSent: new Date() },
    });
    return null;
  }

  const emailContent = await generateEmailContent(
    reportDatasets,
    user.reportsFrequency,
    userLocale
  );
  const changedTimes = reportDatasets.flatMap((ds) =>
    ds.changedInPeriod && ds.lastChanged ? [ds.lastChanged.getTime()] : []
  );
  const latestChangeDate =
    changedTimes.length > 0 ? new Date(Math.max(...changedTimes)).toLocaleDateString(userLocale) : null;

  return {
    userId: user.id,
    userEmail: user.email,
    userLanguage: userLocale,
    emailContent,
    reportData: {
      reportsFrequency: user.reportsFrequency,
      totalDatasets: reportDatasets.length,
      publicDatasetsCount: reportDatasets.length,
      latestChangeDate,
    },
  };
}

/** Checks if user exists and can be updated (dry-run for markReportSent). */
export async function canUpdateReportSent(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  return user !== null;
}

/** Updates lastReportSent timestamp for a user. Call after successful email send. */
export async function markReportSent(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { lastReportSent: new Date() },
  });
}
