export function humanCheckSiteKey(): string | null {
  return (process.env.TURNSTILE_SECRET_KEY && process.env.TURNSTILE_SITE_KEY) || null;
}
