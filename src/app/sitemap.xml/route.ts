import { sitemapIndexXml, xmlResponse } from "@/lib/sitemap";

// A static route would query the database during `next build`, which has none.
export const dynamic = "force-dynamic";

export async function GET() {
  return xmlResponse(await sitemapIndexXml());
}
