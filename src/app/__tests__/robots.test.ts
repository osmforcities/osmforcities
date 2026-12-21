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

  it.each(routing.locales)("disallows the admin pages for %s", (locale) => {
    expect(disallowed()).toContain(`/${locale}/datasets`);
    expect(disallowed()).toContain(`/${locale}/template-hierarchy`);
  });

  it.each(routing.locales)("does not disallow dataset, which has no page, for %s", (locale) => {
    expect(disallowed()).not.toContain(`/${locale}/dataset`);
  });
});
