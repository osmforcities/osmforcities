import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail, createUser } from "@/auth";
import { isTestAuthEnabled } from "@/lib/test-auth";
import { EmailSchema } from "@/schemas/auth";
import { DAY_MS } from "@/lib/time";
import { createLogger } from "@/lib/logger";

const log = createLogger("api/auth/test-signin");

export async function POST(request: NextRequest) {
  if (!isTestAuthEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const parsed = EmailSchema.safeParse((await request.json()).email);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Valid email is required" },
        { status: 400 }
      );
    }

    const email = parsed.data;

    let user = await findUserByEmail(email);
    if (!user) {
      user = await createUser(email);
    }

    const testSession = {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        isAdmin: user.isAdmin,
        language: user.language || "en",
      },
      expires: new Date(Date.now() + DAY_MS).toISOString(),
    };

    const sessionToken = Buffer.from(JSON.stringify(testSession)).toString(
      "base64"
    );

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
    });

    response.cookies.set("test-auth-session", sessionToken, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      maxAge: 24 * 60 * 60,
    });

    return response;
  } catch (error) {
    log.error("Error in test sign-in", { error });
    return NextResponse.json({ error: "Failed to sign in" }, { status: 500 });
  }
}
