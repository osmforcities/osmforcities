import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { cronSecretError } from "@/lib/cron-auth";
import { signedOutCreatesPerHour } from "@/lib/public-datasets";
import {
  ALERT_AT_SATURATED_HOURS,
  budgetAlertEmail,
  saturatedHours,
} from "@/lib/tasks/budget-alert";
import { DAY_MS } from "@/lib/time";
import { createLogger } from "@/lib/logger";

const log = createLogger("budget-alert");

export async function POST(req: NextRequest) {
  const authError = cronSecretError(req);
  if (authError) return authError;

  try {
    const budget = signedOutCreatesPerHour();
    const now = new Date();
    const created = await prisma.dataset.findMany({
      where: { createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
      select: { createdAt: true },
    });
    const hours = saturatedHours(created.map((row) => row.createdAt), budget, now);

    let emailsSent = 0;
    let emailsFailed = 0;
    if (hours >= ALERT_AT_SATURATED_HOURS) {
      const admins = await prisma.user.findMany({
        where: { isAdmin: true },
        select: { email: true },
      });
      const email = budgetAlertEmail(hours, budget);
      for (const admin of admins) {
        try {
          await sendEmail({ to: admin.email, ...email });
          emailsSent++;
        } catch (error) {
          emailsFailed++;
          log.error("Budget alert email failed", { to: admin.email, error });
        }
      }
      log.info("Budget alert sent", { hours, budget, emailsSent, emailsFailed });
    }

    return NextResponse.json({
      success: true,
      data: { task: "budget-alert", budget, saturatedHours: hours, emailsSent, emailsFailed },
    });
  } catch (error) {
    log.error("budget-alert task failed", { error });
    return NextResponse.json(
      {
        error: "Failed to execute budget-alert task",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
