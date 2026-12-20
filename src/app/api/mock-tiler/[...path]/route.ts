import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { isTestAuthEnabled } from "@/lib/test-auth";
import {
  featureFetchTally,
  mockTilerState,
  resetMockTiler,
} from "@/lib/mocks/tiler";
import type { TileJob } from "@/lib/tiler/client";

/**
 * Fake tiler for Playwright: the calls src/lib/tiler/client.ts makes, plus
 * POST control so a spec moves a bake between stages. Every bake serves the
 * same committed fixture archive, and the fixture stats unless control set
 * the job's own.
 */

type Context = { params: Promise<{ path: string[] }> };

const FIXTURES = path.join(process.cwd(), "src/lib/mocks/tiler");
const notFound = () => new NextResponse(null, { status: 404 });

const SWITCHES = [
  "overpassCount",
  "overpassEmpty",
  "countTimesOut",
  "countHeld",
  "submitFails",
  "tilerDown",
] as const;
type Switches = Pick<ReturnType<typeof mockTilerState>, (typeof SWITCHES)[number]>;

type ControlBody =
  | { reset: true }
  | ({ jobId: string; stats?: unknown } & Omit<TileJob, "id">)
  | Partial<Switches>;

export async function GET(_request: NextRequest, { params }: Context) {
  if (!isTestAuthEnabled()) return notFound();
  const [head, id, file] = (await params).path;
  const state = mockTilerState();
  if (head === "status" && !id) {
    if (state.tilerDown) return new NextResponse(null, { status: 503 });
    return NextResponse.json({ ok: true });
  }
  if (head === "control" && !id) {
    return NextResponse.json({
      countProbes: state.countProbes,
      featureFetches: featureFetchTally.total(),
    });
  }
  const job = head === "jobs" && id ? state.jobs.get(id) : undefined;
  if (!job) return notFound();
  if (!file) return NextResponse.json(job);
  const stats = state.stats.get(id);
  if (file === "stats.json" && stats) return NextResponse.json(stats);
  if (!["output.pmtiles", "stats.json", "data.geojson"].includes(file)) {
    return notFound();
  }
  return new NextResponse(await readFile(path.join(FIXTURES, file)));
}

export async function POST(request: NextRequest, { params }: Context) {
  if (!isTestAuthEnabled()) return notFound();
  const [head, ...rest] = (await params).path;
  if (rest.length) return notFound();
  const state = mockTilerState();

  if (head === "jobs") {
    if (state.submitFails) return new NextResponse(null, { status: 500 });
    const { id } = (await request.json()) as { id: string };
    if (!state.jobs.has(id)) state.jobs.set(id, { id, state: "queued" });
    return new NextResponse(null, { status: 202 });
  }
  if (head !== "control") return notFound();

  const body = (await request.json()) as ControlBody;
  if ("reset" in body) resetMockTiler();
  else if ("jobId" in body) {
    const { jobId, stats, ...job } = body;
    state.jobs.set(jobId, { id: jobId, ...job });
    if (stats) state.stats.set(jobId, stats);
  } else {
    Object.assign(
      state,
      Object.fromEntries(SWITCHES.filter((key) => key in body).map((key) => [key, body[key]]))
    );
  }
  return new NextResponse(null, { status: 204 });
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  if (!isTestAuthEnabled()) return notFound();
  const [head, id, ...rest] = (await params).path;
  if (head !== "jobs" || !id || rest.length) return notFound();
  mockTilerState().jobs.delete(id);
  return new NextResponse(null, { status: 204 });
}
