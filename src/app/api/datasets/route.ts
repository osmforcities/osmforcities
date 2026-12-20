import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import {
  CreationBudgetUsedUpError,
  HumanCheckFailedError,
  getOrCreateDataset,
} from "@/lib/dataset-operations";
import { passesHumanCheck } from "@/lib/human-check";
import { publicDatasetsEnabled } from "@/lib/public-datasets";
import { isValidTemplateIdentifier } from "@/lib/template-resolver";
import { routing } from "@/i18n/routing";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api/datasets");

const CreateDatasetSchema = z.object({
  areaId: z.number().int().positive(),
  templateId: z.string().refine(isValidTemplateIdentifier),
  token: z.string().max(2048).optional(),
});

const NOT_FOUND_PREFIXES = [
  "Template not found:",
  "Template is not active:",
  "Template is deprecated:",
  "Area not found:",
];

export async function POST(request: NextRequest) {
  const parsed = CreateDatasetSchema.safeParse(
    await request.json().catch(() => null)
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { areaId, templateId, token } = parsed.data;

  const signedIn = !!(await auth())?.user;
  if (!signedIn && !publicDatasetsEnabled()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { dataset } = await getOrCreateDataset(
      areaId,
      templateId,
      routing.defaultLocale,
      signedIn
        ? { visit: "signedIn" }
        : { visit: "signedOutCreate", passesHumanCheck: () => passesHumanCheck(token) }
    );
    return NextResponse.json({ id: dataset.id });
  } catch (error) {
    if (error instanceof HumanCheckFailedError) {
      return NextResponse.json({ error: "human_check_failed" }, { status: 403 });
    }
    if (error instanceof CreationBudgetUsedUpError) {
      return NextResponse.json({ error: "creation_budget_used_up" }, { status: 429 });
    }
    const message = error instanceof Error ? error.message : "";
    if (NOT_FOUND_PREFIXES.some((prefix) => message.startsWith(prefix))) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    logger.error("Dataset creation failed", { areaId, templateId, error });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
