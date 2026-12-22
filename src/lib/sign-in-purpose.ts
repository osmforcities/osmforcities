import { prisma } from "@/lib/db";
import { resolveAreaName } from "@/lib/area-name";
import { storedAreaDetails } from "@/lib/area-details";
import { parseAreaId } from "@/lib/area-route";
import { safeReturnPath } from "@/lib/return-path";
import { isValidTemplateIdentifier, resolveTemplate } from "@/lib/template-resolver";
import { resolveTemplateForLocale } from "@/lib/template-locale";
import { createLogger } from "@/lib/logger";

const log = createLogger("sign-in-purpose");

const SIGN_IN_INTENTS = ["follow", "download"] as const;

export type SignInIntent = (typeof SIGN_IN_INTENTS)[number];

export type SignInPurpose = { intent: SignInIntent; dataset: string; area: string };

const DATASET_PAGE_PATH = /^\/[^/]+\/area\/(\d+)\/dataset\/([^/?#]+)(?:[/?#]|$)/;

const isSignInIntent = (value: unknown): value is SignInIntent =>
  SIGN_IN_INTENTS.includes(value as SignInIntent);

/** Names come from the database by the ids in `returnTo`, never from the URL itself. */
export async function signInPurpose(
  returnTo: unknown,
  intent: unknown,
  locale: string
): Promise<SignInPurpose | null> {
  if (!isSignInIntent(intent)) return null;
  const match = safeReturnPath(returnTo).match(DATASET_PAGE_PATH);
  if (!match) return null;
  const areaId = parseAreaId(match[1]);
  const templateId = match[2];
  if (areaId === null || !isValidTemplateIdentifier(templateId)) return null;
  const [areaRow, template] = await Promise.all([
    prisma.area.findUnique({
      where: { id: areaId },
      select: { name: true, names: true, details: true },
    }),
    resolveTemplate(templateId),
  ]).catch((error) => {
    log.error("Sign-in heading lookup failed", { areaId, templateId, error });
    return [null, null] as const;
  });
  if (!areaRow || !template?.isActive || template.deprecatesAt) return null;
  return {
    intent,
    dataset: resolveTemplateForLocale(template, locale).name,
    area: resolveAreaName(storedAreaDetails(areaRow.details, locale) ?? areaRow, locale),
  };
}
