import { NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";

const log = createLogger("cron-auth");

export function cronSecretError(req: Request): NextResponse | null {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    log.warn("Missing or invalid authorization header");
    return NextResponse.json(
      { error: "Missing or invalid authorization header" },
      { status: 401 }
    );
  }

  const expectedSecret = process.env.CRON_ROUTE_SECRET;
  if (!expectedSecret) {
    log.error("CRON_ROUTE_SECRET environment variable not set");
    return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
  }

  if (authHeader.substring(7) !== expectedSecret) {
    log.warn("Invalid cron secret provided");
    return NextResponse.json({ error: "Invalid secret" }, { status: 401 });
  }

  return null;
}
