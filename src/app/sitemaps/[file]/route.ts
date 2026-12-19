import { sitemapFileXml, xmlResponse } from "@/lib/sitemap";

// A static route would query the database during `next build`, which has none.
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  return xmlResponse(file.endsWith(".xml") ? await sitemapFileXml(file.slice(0, -".xml".length)) : null);
}
