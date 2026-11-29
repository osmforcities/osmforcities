import { describe, it, expect, beforeEach, vi } from "vitest";
import { getEmailT, clearMessageCache, type Locale } from "../email-i18n";

// Mock the file system
vi.mock("fs", () => ({
  promises: {
    readFile: vi.fn(),
  },
}));

import { promises as fs } from "fs";

const ptMessages = {
  Email: {
    unsubscribe: "Para parar de receber estes e-mails, acesse a {preferencesLink}.",
  },
};

describe("getEmailT", () => {
  beforeEach(() => {
    clearMessageCache();
    vi.resetAllMocks();
  });

  it("passes HTML link values through unescaped", async () => {
    vi.mocked(fs.readFile).mockResolvedValueOnce(JSON.stringify(ptMessages));
    const url = "http://localhost:3000/preferences";
    const t = await getEmailT("pt-BR" as Locale);
    const result = t("unsubscribe", {
      preferencesLink: `<a href="${url}">página de preferências</a>`,
    });
    expect(result).toContain(`<a href="${url}"`);
    expect(result).toContain(">página de preferências</a>");
    expect(result).not.toContain("{preferencesLink}");
  });
});
