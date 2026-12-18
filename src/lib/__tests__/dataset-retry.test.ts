import { describe, it, expect } from "vitest";
import {
  dueForRefreshWhere,
  isCountProbeDue,
  isRetryDue,
  retryWaitMs,
} from "../dataset-retry";
import { MINUTE_MS, HOUR_MS, DAY_MS } from "@/lib/time";

describe("isRetryDue", () => {
  const now = new Date("2026-10-05T12:00:00Z");
  const row = (agoMs: number | null, consecutiveFailures: number, tilesError: string | null = null) => ({
    lastAttempted: agoMs === null ? null : new Date(now.getTime() - agoMs),
    consecutiveFailures,
    tilesError,
  });

  it("is due when the row was never attempted", () => {
    expect(isRetryDue(row(null, 0), now)).toBe(true);
  });

  it("follows the ladder from lastAttempted", () => {
    expect(isRetryDue(row(14 * MINUTE_MS, 1), now)).toBe(false);
    expect(isRetryDue(row(16 * MINUTE_MS, 1), now)).toBe(true);
    expect(isRetryDue(row(59 * MINUTE_MS, 2), now)).toBe(false);
    expect(isRetryDue(row(61 * MINUTE_MS, 2), now)).toBe(true);
  });

  it("keeps the weekly wait after a too-large refusal", () => {
    expect(isRetryDue(row(6 * DAY_MS, 1, "too_large: out of memory"), now)).toBe(false);
    expect(isRetryDue(row(8 * DAY_MS, 1, "too_large: out of memory"), now)).toBe(true);
  });
});

describe("isCountProbeDue", () => {
  const now = new Date("2026-10-05T12:00:00Z");
  const counting = (agoMs: number, consecutiveFailures = 0) => ({
    tilesState: "counting" as const,
    lastAttempted: new Date(now.getTime() - agoMs),
    consecutiveFailures,
  });

  it("leaves a probe alone while it may still be running", () => {
    expect(isCountProbeDue(counting(9 * MINUTE_MS), now)).toBe(false);
  });

  it("picks up a probe lost past its 10 minute budget", () => {
    expect(isCountProbeDue(counting(11 * MINUTE_MS), now)).toBe(true);
  });

  it("waits out the timed-out verdict before probing again", () => {
    expect(isCountProbeDue(counting(29 * MINUTE_MS, 1), now)).toBe(false);
    expect(isCountProbeDue(counting(31 * MINUTE_MS, 1), now)).toBe(true);
  });

  it("is never due for a row past counting", () => {
    expect(isCountProbeDue({ ...counting(DAY_MS), tilesState: "pending" }, now)).toBe(false);
  });
});

describe("retryWaitMs", () => {
  it("keeps the daily cadence for a healthy row", () => {
    expect(retryWaitMs(0, null)).toBe(DAY_MS);
  });

  it("climbs the ladder: 15 min, 1 h, 6 h", () => {
    expect(retryWaitMs(1, null)).toBe(15 * MINUTE_MS);
    expect(retryWaitMs(2, "job failed")).toBe(HOUR_MS);
    expect(retryWaitMs(3, null)).toBe(6 * HOUR_MS);
  });

  it("settles on daily above three failures, never giving up", () => {
    expect(retryWaitMs(4, null)).toBe(DAY_MS);
    expect(retryWaitMs(50, "job failed")).toBe(DAY_MS);
  });

  it("waits a week after a too-large refusal, whatever the count", () => {
    expect(retryWaitMs(1, "too_large: out of memory")).toBe(7 * DAY_MS);
    expect(retryWaitMs(9, "too_large: out of memory")).toBe(7 * DAY_MS);
  });
});

describe("dueForRefreshWhere", () => {
  const now = new Date("2026-10-05T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it("has one clause per wait, each cut off at now minus that wait", () => {
    const { OR } = dueForRefreshWhere(now);
    const cutoffs = OR.flatMap((c) =>
      c.lastAttempted && "lt" in c.lastAttempted
        ? [(c.lastAttempted.lt as Date).getTime()]
        : []
    ).sort();
    expect(cutoffs).toEqual(
      [
        ago(7 * DAY_MS),
        ago(DAY_MS),
        ago(6 * HOUR_MS),
        ago(HOUR_MS),
        ago(15 * MINUTE_MS),
        ago(10 * MINUTE_MS),
      ].map(
        (d) => d.getTime()
      )
    );
    expect(OR.some((c) => c.lastAttempted === null)).toBe(true);
  });

  it("keeps rows with a null tilesError in the ladder clauses", () => {
    // A bare NOT on a nullable column drops NULL rows in SQL.
    const rung = dueForRefreshWhere(now).OR.find(
      (c) => "consecutiveFailures" in c && c.consecutiveFailures === 1
    );
    expect(JSON.stringify(rung)).toContain('{"tilesError":null}');
  });

  it("refreshes a counting row once its probe is past budget", () => {
    const clause = dueForRefreshWhere(now).OR.find(
      (c) => "tilesState" in c && c.tilesState === "counting"
    );
    expect(clause).toMatchObject({
      consecutiveFailures: 0,
      lastAttempted: { lt: ago(10 * MINUTE_MS) },
    });
  });

  it("never refreshes a row whose bake is still pending, on any clause", () => {
    const { OR } = dueForRefreshWhere(now);
    expect(OR).toHaveLength(7);
    for (const clause of OR) {
      expect(JSON.stringify(clause)).toContain(
        '{"OR":[{"tilesState":null},{"NOT":{"tilesState":"pending"}},{"tilesJobId":null}]}'
      );
    }
  });
});
