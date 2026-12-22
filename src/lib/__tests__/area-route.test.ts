import { describe, expect, it } from "vitest";
import { parseAreaId, parseAreaIdOrNotFound } from "../area-route";

describe("parseAreaIdOrNotFound", () => {
  it.each([
    ["1", 1],
    ["2147483647", 2147483647],
  ])("accepts %s", (input, expected) => {
    expect(parseAreaIdOrNotFound(input)).toBe(expected);
  });

  it.each(["0", "-5", "12abc", "2147483648", "999999999999", "", "1.5", "1e3"])(
    "rejects %j",
    (input) => {
      expect(parseAreaId(input)).toBeNull();
      expect(() => parseAreaIdOrNotFound(input)).toThrow();
    }
  );
});
