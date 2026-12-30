import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { SaveDatasetSchema, withTilesState } from "@/schemas/dataset";
import { trackEvent, getClientInfo } from "@/lib/umami";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { getSaveLimit } from "@/lib/save-limit";
import { datasetScreen, SCREEN_SELECT } from "@/lib/dataset-screen";
import { createLogger } from "@/lib/logger";

const log = createLogger("api/datasets/save");

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    const user = session?.user || null;

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: datasetId } = await params;

    const body = await request.json().catch(() => ({}));
    const parsed = SaveDatasetSchema.safeParse({ ...body, datasetId });
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    const { notifyWhenReady: notifyRequested } = parsed.data;

    const dataset = await prisma.dataset.findUnique({
      where: { id: datasetId },
      select: SCREEN_SELECT,
    });

    if (!dataset) {
      return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
    }

    const existingSave = await prisma.datasetSave.findUnique({
      where: {
        userId_datasetId: {
          userId: user.id,
          datasetId,
        },
      },
    });

    const notifyWhenReady =
      notifyRequested && datasetScreen(withTilesState(dataset)) !== "map";

    const turnReportsOn = {
      where: { id: user.id, reportsEnabled: false },
      data: { reportsEnabled: true, lastReportSent: new Date() },
    };

    if (existingSave && notifyRequested) {
      const save = notifyWhenReady
        ? await prisma.$transaction(async (tx) => {
            await tx.user.updateMany(turnReportsOn);
            return tx.datasetSave.update({
              where: { id: existingSave.id },
              data: { notifyWhenReady: true },
            });
          })
        : existingSave;
      return NextResponse.json({ success: true, save });
    }

    if (existingSave) {
      return NextResponse.json(
        { error: "Already saved this dataset" },
        { status: 400 },
      );
    }

    const { save, limit } = await prisma.$transaction(async (tx) => {
      const [count, limit] = await Promise.all([
        tx.datasetSave.count({ where: { userId: user.id } }),
        getSaveLimit(user.id, tx),
      ]);
      if (count >= limit) return { save: null, limit };
      const save = await tx.datasetSave.create({
        data: {
          userId: user.id,
          datasetId,
          notifyWhenReady,
        },
      });
      await tx.user.updateMany(turnReportsOn);
      return { save, limit };
    });

    if (!save) {
      return NextResponse.json(
        { error: "save_limit_reached", limit },
        { status: 403 },
      );
    }

    await trackEvent(ANALYTICS_EVENTS.DATASET_SAVE, `/datasets/${datasetId}/save`, getClientInfo(request.headers));

    return NextResponse.json({ success: true, save });
  } catch (error) {
    log.error("Error saving dataset", { error });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    const user = session?.user || null;

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: datasetId } = await params;

    const existingSave = await prisma.datasetSave.findUnique({
      where: {
        userId_datasetId: {
          userId: user.id,
          datasetId,
        },
      },
    });

    if (!existingSave) {
      return NextResponse.json(
        { error: "Not saved this dataset" },
        { status: 400 },
      );
    }

    await prisma.datasetSave.delete({
      where: {
        userId_datasetId: {
          userId: user.id,
          datasetId,
        },
      },
    });

    await trackEvent(ANALYTICS_EVENTS.DATASET_UNSAVE, `/datasets/${datasetId}/unsave`, getClientInfo(request.headers));

    return NextResponse.json({ success: true });
  } catch (error) {
    log.error("Error unsaving dataset", { error });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
