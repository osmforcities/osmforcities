import { describe, it, expect } from "vitest";
import { saturatedHours } from "../budget-alert";
import { HOUR_MS, MINUTE_MS } from "@/lib/time";

const now = new Date("2026-12-19T12:00:00Z");
const hoursAgo = (hours: number, extraMinutes = 0) =>
  new Date(now.getTime() - hours * HOUR_MS - extraMinutes * MINUTE_MS);

describe("saturatedHours", () => {
  it("counts an hour whose creations reach the budget", () => {
    const createdAt = [hoursAgo(0, 10), hoursAgo(0, 20)];
    expect(saturatedHours(createdAt, 2, now)).toBe(1);
  });

  it("skips an hour below the budget", () => {
    expect(saturatedHours([hoursAgo(0, 10)], 2, now)).toBe(0);
  });

  it("counts each saturated hour once", () => {
    const createdAt = [
      hoursAgo(0, 5), hoursAgo(0, 15), hoursAgo(0, 25),
      hoursAgo(5, 5), hoursAgo(5, 50),
      hoursAgo(23, 1), hoursAgo(23, 59),
    ];
    expect(saturatedHours(createdAt, 2, now)).toBe(3);
  });

  it("ignores creations older than 24 hours", () => {
    const createdAt = [hoursAgo(24, 1), hoursAgo(24, 2)];
    expect(saturatedHours(createdAt, 2, now)).toBe(0);
  });

  it("finds nothing with a budget of zero", () => {
    expect(saturatedHours([hoursAgo(0, 1)], 0, now)).toBe(0);
  });
});
