import { describe, it, expect } from "vitest";
import { isRTL } from "../constants";

describe("isRTL", () => {
  it("is true for a right-to-left registry entry", () => {
    expect(isRTL("ar")).toBe(true);
  });

  it("is false for left-to-right entries", () => {
    expect(isRTL("en")).toBe(false);
    expect(isRTL("pt-BR")).toBe(false);
  });
});
