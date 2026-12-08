import { NextRequest, NextResponse } from "next/server";
import { findTokenUser, signIn } from "@/auth";
import { getBaseUrl } from "@/lib/utils";
import { safeReturnPath } from "@/lib/return-path";
import { prisma } from "@/lib/db";
import { trackEvent, getClientInfo } from "@/lib/umami";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";

export async function GET(request: NextRequest) {
  const baseUrl = getBaseUrl(request);
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.redirect(new URL("/?error=invalid-token", baseUrl));
    }

    // Not consumed here: signIn consumes it in the provider
    const verificationResult = await findTokenUser(token);

    if (!verificationResult || !verificationResult.user) {
      return NextResponse.redirect(
        new URL("/?error=invalid-or-expired-token", baseUrl)
      );
    }

    if (!verificationResult.user.emailVerified) {
      await trackEvent(ANALYTICS_EVENTS.SIGN_UP, "/sign-up", getClientInfo(request.headers));
    } else {
      await trackEvent(ANALYTICS_EVENTS.SIGN_IN, "/sign-in", getClientInfo(request.headers));
    }

    await prisma.user.update({
      where: { id: verificationResult.user.id },
      data: { emailVerified: new Date() },
    });

    await signIn("magic-link", { token, redirect: false });

    const returnTo = safeReturnPath(searchParams.get("returnTo"));
    return NextResponse.redirect(new URL(returnTo, baseUrl));
  } catch {
    // Use baseUrl for error redirect as well
    return NextResponse.redirect(
      new URL("/?error=verification-failed", baseUrl)
    );
  }
}
