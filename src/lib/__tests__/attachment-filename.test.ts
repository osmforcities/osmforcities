import { describe, it, expect } from "vitest";
import {
  attachmentDisposition,
  filenameFromDisposition,
} from "../attachment-filename";

describe("attachmentDisposition", () => {
  it("keeps accented letters in filename* and strips them in the ASCII fallback", () => {
    expect(attachmentDisposition("Schools-Évora.geojson")).toBe(
      "attachment; filename=\"Schools-Evora.geojson\"; filename*=UTF-8''Schools-%C3%89vora.geojson"
    );
  });

  it("turns spaces and punctuation into underscores", () => {
    expect(attachmentDisposition("Bike lanes-São Paulo.geojson")).toBe(
      "attachment; filename=\"Bike_lanes-Sao_Paulo.geojson\"; filename*=UTF-8''Bike_lanes-S%C3%A3o_Paulo.geojson"
    );
    expect(attachmentDisposition(`Parks-St. John's (North)*!/"x".geojson`)).toBe(
      "attachment; filename=\"Parks-St._John_s_North_x_.geojson\"; filename*=UTF-8''Parks-St._John_s_North_x_.geojson"
    );
  });

  it("spells out letters that have no accent to strip in the ASCII fallback", () => {
    expect(attachmentDisposition("Parks-Łódź.geojson")).toContain('filename="Parks-Lodz.geojson"');
    expect(attachmentDisposition("Parks-Straße-Tromsø-Ærø-Đakovo.geojson")).toContain(
      'filename="Parks-Strasse-Tromso-AEro-Dakovo.geojson"'
    );
  });

  it("keeps non-Latin names in filename*", () => {
    const header = attachmentDisposition("Parks-Київ.geojson");
    expect(header).toBe(
      "attachment; filename=\"Parks-_.geojson\"; filename*=UTF-8''Parks-%D0%9A%D0%B8%D1%97%D0%B2.geojson"
    );
    expect(filenameFromDisposition(header)).toBe("Parks-Київ.geojson");
  });

  it("keeps combining vowel signs in filename*", () => {
    for (const area of ["मुंबई", "กรุงเทพ", "தமிழ்நாடு"]) {
      const name = `Parks-${area}.geojson`;
      expect(filenameFromDisposition(attachmentDisposition(name))).toBe(name);
    }
  });

  it("produces a header value with ASCII only", () => {
    expect(attachmentDisposition("Escolas-東京.geojson")).toMatch(/^[\x20-\x7e]+$/);
  });
});

describe("filenameFromDisposition", () => {
  it("prefers filename* over filename", () => {
    expect(
      filenameFromDisposition(
        "attachment; filename=\"Schools-Evora.geojson\"; filename*=UTF-8''Schools-%C3%89vora.geojson"
      )
    ).toBe("Schools-Évora.geojson");
  });

  it("falls back to the quoted filename", () => {
    expect(filenameFromDisposition('attachment; filename="a.geojson"')).toBe("a.geojson");
  });

  it("returns null without a header or a name", () => {
    expect(filenameFromDisposition(null)).toBeNull();
    expect(filenameFromDisposition("attachment")).toBeNull();
  });

  it("falls back to filename when filename* is malformed", () => {
    expect(
      filenameFromDisposition("attachment; filename=\"a.geojson\"; filename*=UTF-8''%E0%A4%A")
    ).toBe("a.geojson");
  });
});
