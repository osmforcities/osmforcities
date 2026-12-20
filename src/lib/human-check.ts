import { createLogger } from "@/lib/logger";
import { SECOND_MS } from "@/lib/time";

const logger = createLogger("human-check");

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function humanCheckKeys(): { siteKey: string; secret: string } | null {
  const siteKey = process.env.TURNSTILE_SITE_KEY;
  const secret = process.env.TURNSTILE_SECRET_KEY;
  return siteKey && secret ? { siteKey, secret } : null;
}

export function humanCheckSiteKey(): string | null {
  return humanCheckKeys()?.siteKey ?? null;
}

export async function passesHumanCheck(token: string | undefined): Promise<boolean> {
  const keys = humanCheckKeys();
  if (!token || !keys) return false;
  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret: keys.secret, response: token }),
      signal: AbortSignal.timeout(10 * SECOND_MS),
    });
    const result: { success?: boolean; "error-codes"?: string[] } = await response.json();
    if (result.success !== true) {
      logger.info("Human check refused", { errorCodes: result["error-codes"] });
    }
    return result.success === true;
  } catch (error) {
    logger.warn("Human check could not reach the provider", { error });
    return false;
  }
}
