import { DAY_MS, HOUR_MS } from "@/lib/time";

export const ALERT_AT_SATURATED_HOURS = 3;

export function saturatedHours(createdAt: Date[], budget: number, now: Date): number {
  if (budget <= 0) return 0;
  const perHour = new Map<number, number>();
  for (const date of createdAt) {
    const age = now.getTime() - date.getTime();
    if (age < 0 || age >= DAY_MS) continue;
    const hour = Math.floor(age / HOUR_MS);
    perHour.set(hour, (perHour.get(hour) ?? 0) + 1);
  }
  return [...perHour.values()].filter((count) => count >= budget).length;
}

// Admin-only email, intentionally not translated
export function budgetAlertEmail(hours: number, budget: number) {
  return {
    subject: `Signed-out creation budget reached in ${hours} hours`,
    text: [
      `New Datasets, signed in or not, reached the signed-out creation budget of ${budget} new Datasets per hour in ${hours} of the last 24 hours.`,
      "",
      "While the budget is reached, signed-out visitors see the sign-in page instead of a new map.",
      "Raise ANON_DATASET_CREATE_PER_HOUR, or check recent Dataset creations for abuse.",
    ].join("\n"),
  };
}
