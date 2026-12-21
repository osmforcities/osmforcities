import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import MdxLayout from "@/components/mdx-layout";
import {
  CONTACT_FORM_URL,
  GITHUB_REPO_URL,
  VITOR_GITHUB_URL,
} from "@/lib/constants";
import { Link } from "@/i18n/navigation";

const LINKS = {
  vitor: VITOR_GITHUB_URL,
  repo: GITHUB_REPO_URL,
  contact: CONTACT_FORM_URL,
  license: "https://www.openstreetmap.org/copyright",
  osm: "https://www.openstreetmap.org",
  ruben: "https://github.com/Rub21",
  junior: "https://github.com/yunica",
  marc: "https://github.com/kamicut",
  lane: "https://github.com/LanesGood",
  devseed: "https://developmentseed.org",
  overpass: "https://overpass-api.de",
  nominatim: "https://nominatim.org",
  maplibre: "https://maplibre.org",
  openfreemap: "https://openfreemap.org",
  pmtiles: "https://docs.protomaps.com/pmtiles/",
  pinhead: "https://pinhead.ink",
};

const links = Object.fromEntries(
  Object.entries(LINKS).map(([tag, href]) => [
    tag,
    (chunks: ReactNode) => (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {chunks}
      </a>
    ),
  ]),
) as Record<keyof typeof LINKS, (chunks: ReactNode) => ReactNode>;

const PRINCIPLES = ["free", "openSource", "openData"] as const;
const CREDITS = [
  "mappers",
  "earlyContributors",
  "devseed",
  "projects",
  "feedback",
] as const;

export default function AboutContent() {
  const t = useTranslations("AboutPage");

  return (
    <MdxLayout>
      <h1>{t("title")}</h1>
      <p>
        {t.rich("intro", {
          ...links,
          strong: (chunks) => <strong>{chunks}</strong>,
        })}
      </p>
      <p>{t.rich("story", links)}</p>
      <h2>{t("principlesTitle")}</h2>
      <p>{t("principlesIntro")}</p>
      <ul>
        {PRINCIPLES.map((key) => (
          <li key={key}>{t.rich(`principles.${key}`, links)}</li>
        ))}
      </ul>
      <p>{t.rich("support", links)}</p>
      <h2>{t("creditsTitle")}</h2>
      <ul>
        {CREDITS.map((key) => (
          <li key={key}>{t.rich(`credits.${key}`, links)}</li>
        ))}
      </ul>
      <h2>{t("translationsTitle")}</h2>
      <p>{t.rich("translationsNotice", links)}</p>
      <h2>{t("privacyTitle")}</h2>
      <p>
        {t.rich("privacyDescription", {
          link: (chunks) => <Link href="/privacy">{chunks}</Link>,
        })}
      </p>
      <h2>{t("trademarksTitle")}</h2>
      <p>{t("trademarksNotice")}</p>
    </MdxLayout>
  );
}
