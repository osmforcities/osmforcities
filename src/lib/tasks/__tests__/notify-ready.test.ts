import { describe, it, expect, beforeEach, vi } from "vitest";
import { AVAILABLE_LOCALES } from "@/i18n/constants";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { notifyDatasetReady } from "../notify-ready";

vi.mock("@/lib/db", () => ({
  prisma: {
    datasetSave: { findMany: vi.fn(), updateMany: vi.fn() },
    dataset: { findUniqueOrThrow: vi.fn() },
  },
}));

const log = vi.hoisted(() => ({ error: vi.fn(), debug: vi.fn() }));
vi.mock("@/lib/logger", () => ({ createLogger: () => log }));

// The real sender: a no-op under NODE_ENV=test, exactly as with EMAIL_DISABLE.
vi.mock("@/lib/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/email")>();
  return { sendEmail: vi.fn(real.sendEmail) };
});

const save = (
  id: string,
  email: string,
  language: string,
  reportsEnabled = true
) => ({
  id,
  user: { email, language, reportsEnabled },
});

const dataset = () => ({
  areaId: 271110,
  templateId: "schools",
  cityName: "Amsterdam",
  area: { name: "Amsterdam", names: { pt: "Amesterdão" } },
  template: {
    name: "Schools",
    description: null,
    translations: [{ locale: "pt-BR", name: "Escolas", description: null }],
  },
});

const findMany = vi.mocked(prisma.datasetSave.findMany);
const updateMany = vi.mocked(prisma.datasetSave.updateMany);
const findDataset = vi.mocked(prisma.dataset.findUniqueOrThrow);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://osmforcities.test");
  findMany.mockResolvedValue([
    save("s1", "a@x.test", "en"),
    save("s2", "b@x.test", "pt-BR"),
  ] as never);
  updateMany.mockResolvedValue({ count: 1 } as never);
  findDataset.mockResolvedValue(dataset() as never);
});

describe("notifyDatasetReady", () => {
  it("sends one mail per flagged save in the user's language, then clears each flag", async () => {
    await notifyDatasetReady("ds-1", 42);

    expect(findMany.mock.calls[0][0]?.where).toEqual({
      datasetId: "ds-1",
      notifyWhenReady: true,
    });
    expect(findDataset).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledTimes(2);
    const [en, pt] = vi.mocked(sendEmail).mock.calls.map(([o]) => o);
    expect(en.to).toBe("a@x.test");
    expect(en.subject).toBe("The map of Schools in Amsterdam is ready");
    expect(en.html).toContain(
      'href="https://osmforcities.test/en/area/271110/dataset/schools?'
    );
    expect(pt.subject).toBe("O mapa de Escolas em Amesterdão está pronto");
    expect(pt.html).toContain("/pt-BR/area/271110/dataset/schools");
    expect(updateMany.mock.calls.map(([a]) => a.where)).toEqual([
      { id: "s1", notifyWhenReady: true },
      { id: "s2", notifyWhenReady: true },
    ]);
  });

  it("email off in Preferences sends nothing but still clears the flag", async () => {
    findMany.mockResolvedValue([
      save("s1", "a@x.test", "en", false),
      save("s2", "b@x.test", "en"),
    ] as never);

    await notifyDatasetReady("ds-1", 42);

    expect(vi.mocked(sendEmail).mock.calls.map(([o]) => o.to)).toEqual([
      "b@x.test",
    ]);
    expect(updateMany.mock.calls.map(([a]) => a.where)).toEqual([
      { id: "s1", notifyWhenReady: true },
      { id: "s2", notifyWhenReady: true },
    ]);
  });

  it("an empty bake sends nothing and keeps the flags", async () => {
    await notifyDatasetReady("ds-1", 0);

    expect(findMany).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("a failed send keeps that save's flag and still mails the others", async () => {
    const error = new Error("postmark 500");
    vi.mocked(sendEmail).mockRejectedValueOnce(error);

    await expect(notifyDatasetReady("ds-1", 42)).resolves.toBeUndefined();

    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(updateMany.mock.calls.map(([a]) => a.where)).toEqual([
      { id: "s2", notifyWhenReady: true },
    ]);
    expect(log.error).toHaveBeenCalledExactlyOnceWith("Map-ready email failed", {
      saveId: "s1",
      error,
    });
  });

  it("never throws, even when the lookup fails", async () => {
    findMany.mockRejectedValue(new Error("db blip"));

    await expect(notifyDatasetReady("ds-1", 42)).resolves.toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("an unsaved dataset (no flagged saves) sends nothing", async () => {
    findMany.mockResolvedValue([] as never);

    await notifyDatasetReady("ds-1", 42);

    expect(findDataset).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it.each(AVAILABLE_LOCALES)("renders %s with button and preferences footer", async (locale) => {
    findMany.mockResolvedValue([save("s1", "a@x.test", locale)] as never);

    await notifyDatasetReady("ds-1", 42);

    const { html, text } = vi.mocked(sendEmail).mock.calls[0][0];
    const mapUrl = `https://osmforcities.test/${locale}/area/271110/dataset/schools`;
    const preferencesUrl = `https://osmforcities.test/${locale}/preferences`;
    expect(html).toContain(`lang="${locale}"`);
    expect(html).toMatch(/<h1[^>]*>[^<]+<\/h1>/);
    expect(html).not.toMatch(/\{\w+\}/);
    expect(text?.split(mapUrl)).toHaveLength(2);
    expect(text?.split(preferencesUrl)).toHaveLength(2);
  });

  it("labels the button in English for English users", async () => {
    findMany.mockResolvedValue([save("s1", "a@x.test", "en")] as never);

    await notifyDatasetReady("ds-1", 42);

    expect(vi.mocked(sendEmail).mock.calls[0][0].text?.replace(/\s+/g, " ")).toContain(
      "Open the map [https://osmforcities.test/en/area/271110/dataset/schools?utm_source=email&utm_medium=email&utm_campaign=map_ready]"
    );
  });

  it("tags every link with the map_ready campaign", async () => {
    findMany.mockResolvedValue([save("s1", "a@x.test", "en")] as never);

    await notifyDatasetReady("ds-1", 42);

    const { html = "" } = vi.mocked(sendEmail).mock.calls[0][0];
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);
    expect(hrefs).toEqual([
      "https://osmforcities.test/en/area/271110/dataset/schools?utm_source=email&utm_medium=email&utm_campaign=map_ready",
      "https://osmforcities.test/en/preferences?utm_source=email&utm_medium=email&utm_campaign=map_ready",
    ]);
  });

  it("escapes OSM-sourced names in the HTML body", async () => {
    findMany.mockResolvedValue([save("s1", "a@x.test", "en")] as never);
    findDataset.mockResolvedValue({
      ...dataset(),
      area: { name: "<b>Town</b>", names: {} },
    } as never);

    await notifyDatasetReady("ds-1", 42);

    expect(vi.mocked(sendEmail).mock.calls[0][0].html).toContain(
      "&lt;b&gt;Town&lt;/b&gt;"
    );
  });
});
