import { htmlToText } from "html-to-text";
import { isRTL } from "@/i18n/constants";
import { getEmailBaseUrl, type getEmailT, type Locale } from "@/lib/email-i18n";
import { withEmailUtm, type EmailCampaign } from "@/lib/urls";

type EmailTranslator = Awaited<ReturnType<typeof getEmailT>>;

// Email clients ignore stylesheets, CSS variables and web fonts, so the app
// tokens are copied here as hex and every style is inline.
export const COLOR = {
  olive50: "#f6faf5",
  olive100: "#edf6eb",
  olive500: "#57814c",
  olive600: "#3f5c39",
  yellow100: "#fdf3d2",
  yellow500: "#ffbf0f",
  yellow700: "#745b08",
  text: "#222222",
  muted: "#666666",
  white: "#ffffff",
};
const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const PARAGRAPH = `margin: 0 0 24px; color: ${COLOR.text}; font-size: 16px; line-height: 150%;`;
const MUTED = `margin: 0 0 12px; color: ${COLOR.muted}; font-size: 14px; line-height: 150%;`;

const SKIP_IN_PLAIN_TEXT = "html-only";

/** Small UI glyphs: lucide icon name and color, drawn by `pnpm generate-icons`. */
export const EMAIL_GLYPHS = {
  calendar: { icon: "CalendarDays", color: COLOR.muted },
  features: { icon: "Shapes", color: COLOR.muted },
  mappers: { icon: "Users", color: COLOR.muted },
  alert: { icon: "TriangleAlert", color: COLOR.yellow700 },
} as const;

/**
 * Static PNGs in public/email-icons, committed and written by
 * `pnpm generate-icons`. Email clients strip SVG, and static files cache on
 * the CDN by extension.
 */
export const EMAIL_ICON_DIR = "email-icons";

/**
 * A neutral tile for templates removed from the catalog: their own PNG may
 * predate the generator, and the row's warning already names the template.
 * The underscore keeps it clear of kebab-case template ids.
 */
export const EMAIL_REMOVED_TEMPLATE_ICON = "_removed";

export function emailIconUrl(iconName: string): string {
  return `${getEmailBaseUrl()}/${EMAIL_ICON_DIR}/${encodeURIComponent(iconName)}.png`;
}

export function createEmailLink(url: string, text: string): string {
  return `<a href="${url}" style="color: ${COLOR.olive600}; text-decoration: underline;">${text}</a>`;
}

export function emailButton(url: string, label: string): string {
  return `<p style="${PARAGRAPH}"><a href="${url}" style="display: inline-block; background-color: ${COLOR.olive500}; color: ${COLOR.white}; padding: 12px 48px; border-radius: 8px; font-weight: 600; text-decoration: none;">${label}</a></p>`;
}

export function emailParagraph(
  html: string,
  options: { muted?: boolean; skipInPlainText?: boolean } = {}
): string {
  const skipClass = options.skipInPlainText ? ` class="${SKIP_IN_PLAIN_TEXT}"` : "";
  return `<p${skipClass} style="${options.muted ? MUTED : PARAGRAPH}">${html}</p>`;
}

type TextDirection = "ltr" | "rtl";

export function emailDirection(locale: Locale): TextDirection {
  return isRTL(locale) ? "rtl" : "ltr";
}

// Email clients ignore logical properties like padding-inline-end.
function gap(dir: TextDirection, side: "start" | "end", px: number, top = "0"): string {
  const onRight = (side === "end") === (dir === "ltr");
  return onRight ? `${top} ${px}px 0 0` : `${top} 0 0 ${px}px`;
}

function startSide(dir: TextDirection): "left" | "right" {
  return dir === "rtl" ? "right" : "left";
}

function endSide(dir: TextDirection): "left" | "right" {
  return dir === "rtl" ? "left" : "right";
}

interface EmailStat {
  iconUrl: string;
  text: string;
}

interface EmailWarning {
  iconUrl: string;
  title: string;
  body: string;
}

function emailWarning({ iconUrl, title, body }: EmailWarning, dir: TextDirection): string {
  return `<div style="margin: 12px 0 0; padding: 10px 12px; border-${startSide(dir)}: 4px solid ${COLOR.yellow500}; border-radius: 4px; background-color: ${COLOR.yellow100}; color: ${COLOR.yellow700}; font-size: 14px; line-height: 150%;"><img src="${iconUrl}" width="16" height="16" alt="" style="vertical-align: -3px; margin: ${gap(dir, "end", 6)}; border: 0;"><strong>${title}</strong><br>${body}</div>`;
}

function emailStats(stats: EmailStat[], dir: TextDirection): string {
  return stats
    .map(
      ({ iconUrl, text }) =>
        `<div><img src="${iconUrl}" width="14" height="14" alt="" style="vertical-align: -2px; margin: ${gap(dir, "end", 6)}; border: 0;">${text}</div>`
    )
    .join("");
}

export function emailList(rows: string[]): string {
  const cells = rows
    .map((row, i) => {
      const divider = i > 0 ? ` border-top: 1px solid ${COLOR.olive100};` : "";
      return `<tr><td style="padding: 16px;${divider}">${row}</td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: separate; border: 1px solid ${COLOR.olive100}; border-radius: 8px; margin: 0 0 24px;">${cells}</table>`;
}

/**
 * One list row: icon tile, dark title, stats and an outlined action button.
 * With a `link`, the title and action open it. The tile stays unlinked: a link
 * around an alt-less image is an empty link to screen readers. The action is
 * HTML-only so plain text prints the URL once, after the title. Without a
 * `link` (a page that no longer exists) the row is plain text with no action.
 */
export function emailListItem({
  link,
  iconUrl,
  title,
  subtitle,
  stats,
  warning,
  dir,
}: {
  link?: { url: string; action: string };
  iconUrl: string;
  title: string;
  subtitle: string;
  stats: EmailStat[];
  warning?: EmailWarning;
  dir: TextDirection;
}): string {
  const linked = (html: string, style = "") =>
    link ? `<a href="${link.url}" style="text-decoration: none;${style}">${html}</a>` : html;
  // The olive square shows where images are blocked (Outlook, many work clients).
  const tile = `<div style="width: 40px; height: 40px; background-color: ${COLOR.olive100}; border-radius: 8px;"><img src="${iconUrl}" width="40" height="40" alt="" style="display: block; border: 0; border-radius: 8px;"></div>`;
  // Outlook desktop ignores media queries (https://www.caniemail.com/features/css-at-media/), so text and action are aligned tables that stack when narrow.
  const action = link
    ? `<table class="${SKIP_IN_PLAIN_TEXT}" role="presentation" align="${endSide(dir)}" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding: ${gap(dir, "start", 12, "4px")}; white-space: nowrap;"><a href="${link.url}" style="display: inline-block; padding: 6px 14px; border: 1px solid ${COLOR.olive500}; border-radius: 6px; color: ${COLOR.olive600}; font-size: 14px; font-weight: 600; line-height: 150%; text-decoration: none;">${link.action}</a></td></tr></table>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: collapse;">
  <tr>
    <td class="${SKIP_IN_PLAIN_TEXT}" valign="top" width="40" style="padding: ${gap(dir, "end", 12)};">${tile}</td>
    <td valign="top"><table role="presentation" align="${startSide(dir)}" cellpadding="0" cellspacing="0" border="0"><tr><td style="font-size: 16px; line-height: 150%; color: ${COLOR.text};">${linked(`<strong>${title}</strong>`, ` color: ${COLOR.text};`)}<br><span style="color: ${COLOR.muted};">${subtitle}</span><div style="margin: 4px 0 0; color: ${COLOR.muted}; font-size: 14px; line-height: 160%;">${emailStats(stats, dir)}</div></td></tr></table>${action}</td>
  </tr>
</table>${warning ? emailWarning(warning, dir) : ""}`;
}

export function emailPreferencesLine(t: EmailTranslator, locale: Locale, campaign: EmailCampaign): string {
  const url = withEmailUtm(`${getEmailBaseUrl()}/${locale}/preferences`, campaign);
  return t("unsubscribe", { preferencesLink: createEmailLink(url, t("preferencesPage")) });
}

/** URLs break anywhere so a long link never widens the card on phones. */
export function emailUrl(url: string): string {
  return `<span style="word-break: break-all;">${createEmailLink(url, url)}</span>`;
}

/**
 * Wraps body HTML in the shared card and derives the plain-text part.
 * Callers escape interpolated user or OSM data before passing it in.
 */
export function renderEmail({
  locale,
  brandName,
  heading,
  body,
  footer = [],
}: {
  locale: Locale;
  brandName: string;
  heading: string;
  body: string;
  footer?: string[];
}): { html: string; text: string } {
  const dir = emailDirection(locale);
  // Outlook ignores the logical `start` value.
  const align = startSide(dir);
  const footerHtml = footer.map((line) => emailParagraph(line, { muted: true })).join("");
  // The name sits beside the logo so the sender still shows where images are blocked.
  const brand = `<img src="${getEmailBaseUrl()}/email-logo.png" width="32" height="32" alt="" style="display: inline-block; vertical-align: middle; border: 0; border-radius: 7px; background-color: ${COLOR.olive500};"><span style="vertical-align: middle; margin-left: 8px; color: ${COLOR.text}; font-family: ${FONT}; font-size: 16px; font-weight: 600;">${brandName}</span>`;

  const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: collapse; background-color: ${COLOR.olive50};">
  <tr>
    <td align="center" style="padding: 32px 16px 64px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: collapse; max-width: 600px;">
        <tr>
          <td class="${SKIP_IN_PLAIN_TEXT}" align="center" dir="ltr" style="padding: 0 0 24px;">${brand}</td>
        </tr>
        <tr>
          <td lang="${locale}" dir="${dir}" style="padding: 32px; background-color: ${COLOR.white}; border-radius: 8px; font-family: ${FONT}; text-align: ${align};">
            <h1 style="margin: 0 0 24px; color: ${COLOR.text}; font-size: 26px; line-height: 130%;">${heading}</h1>
            ${body}
            ${footerHtml}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;

  const text = htmlToText(html, {
    selectors: [
      { selector: "h1", options: { uppercase: false } },
      { selector: `.${SKIP_IN_PLAIN_TEXT}`, format: "skip" },
      { selector: "img", format: "skip" },
      { selector: "a", options: { hideLinkHrefIfSameAsText: true } },
    ],
  });
  return { html, text };
}
