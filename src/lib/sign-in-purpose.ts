import { prisma } from "@/lib/db";
import { resolveAreaName } from "@/lib/area-name";
import { storedAreaDetails } from "@/lib/area-details";
import { safeReturnPath } from "@/lib/return-path";
import { isValidTemplateIdentifier } from "@/lib/template-resolver";
import { resolveTemplateForLocale } from "@/lib/template-locale";

const SIGN_IN_INTENTS = ["follow", "download"] as const;

export type SignInIntent = (typeof SIGN_IN_INTENTS)[number];

export type SignInPurpose =
  | { intent: SignInIntent; dataset: string; area: string }
  | { area: string };

// Nine digits keep the id inside a Postgres integer
const AREA_PAGE_PATH = /^\/[^/]+\/area\/(\d{1,9})(?:\/dataset\/([^/?#]+))?(?:[/?#]|$)/;

const isSignInIntent = (value: unknown): value is SignInIntent =>
  SIGN_IN_INTENTS.includes(value as SignInIntent);

/** Names come from the database by the ids in `returnTo`, never from the URL itself. */
export async function signInPurpose(
  returnTo: unknown,
  intent: unknown,
  locale: string
): Promise<SignInPurpose | null> {
  const match = safeReturnPath(returnTo).match(AREA_PAGE_PATH);
  if (!match) return null;
  const areaId = Number(match[1]);
  const templateId = match[2];

  if (intent !== undefined && !isSignInIntent(intent)) return null;
  if (intent === undefined || !templateId) {
    const area = await findAreaName(areaId, locale);
    return area ? { area } : null;
  }
  if (!isValidTemplateIdentifier(templateId)) return null;
  const [area, template] = await Promise.all([
    findAreaName(areaId, locale),
    prisma.template.findUnique({
      where: { id: templateId },
      select: {
        name: true,
        description: true,
        isActive: true,
        translations: { select: { locale: true, name: true, description: true } },
      },
    }),
  ]);
  if (!area || !template?.isActive) return null;
  return { intent, dataset: resolveTemplateForLocale(template, locale).name, area };
}

async function findAreaName(areaId: number, locale: string): Promise<string | null> {
  const row = await prisma.area.findUnique({
    where: { id: areaId },
    select: { name: true, names: true, details: true },
  });
  return row && resolveAreaName(storedAreaDetails(row.details, locale) ?? row, locale);
}
