import { prisma } from "@/lib/db";
import { MAGIC_LINK_TOKEN_TTL_MS } from "@/lib/magic-link-ttl";
import { MINUTE_MS, DAY_MS } from "@/lib/time";

const LIMITS = [
  { windowMs: 15 * MINUTE_MS, max: 3 },
  { windowMs: DAY_MS, max: 10 },
];

/**
 * Per-email limit on sign-in emails, counted from existing verification
 * tokens. Tokens store no creation time, so it is derived as expires - TTL.
 * Tokens consumed by a sign-in are deleted and stop counting, which is fine:
 * the limit targets addresses that never click.
 */
export async function isMagicLinkRateLimited(
  email: string,
  now: Date = new Date()
): Promise<boolean> {
  for (const { windowMs, max } of LIMITS) {
    const count = await prisma.verificationToken.count({
      where: {
        identifier: email,
        expires: {
          gt: new Date(now.getTime() - windowMs + MAGIC_LINK_TOKEN_TTL_MS),
        },
      },
    });
    if (count >= max) return true;
  }
  return false;
}
