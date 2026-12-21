import { describe, it, expect } from "vitest";
import { routing } from "@/i18n/routing";
import robots from "../robots";

function disallowed() {
  const rules = robots().rules;
  const rule = Array.isArray(rules) ? rules[0] : rules;
  return rule.disallow;
}

describe("robots", () => {
  it.each(routing.locales)("disallows the sign-in page for %s", (locale) => {
    expect(disallowed()).toContain(`/${locale}/enter`);
  });
});
