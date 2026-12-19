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

  it("turns spaces and characters unsafe in file names into underscores", () => {
    expect(attachmentDisposition("Bike lanes-São Paulo.geojson")).toBe(
      "attachment; filename=\"Bike_lanes-Sao_Paulo.geojson\"; filename*=UTF-8''Bike_lanes-S%C3%A3o_Paulo.geojson"
    );
    expect(attachmentDisposition(`Parks-St. John's (North)*!/"x".geojson`)).toBe(
      "attachment; filename=\"Parks-St._John_s_North_x_.geojson\"; filename*=UTF-8''Parks-St._John%27s_%28North%29_!_x_.geojson"
    );
    expect(
      filenameFromDisposition(attachmentDisposition("a\\b:c?d<e>f|g\th\u0000i.geojson"))
    ).toBe("a_b_c_d_e_f_g_h_i.geojson");
  });

  it("puts only RFC 5987 attr-chars in filename*", () => {
    const header = attachmentDisposition(`Parks-St. John's (North) #1 & ~more~ 50% off.geojson`);
    const encoded = header.split("filename*=UTF-8''")[1];
    expect(encoded).toMatch(/^[A-Za-z0-9!#$&+\-.^_`|~%]+$/);
    expect(filenameFromDisposition(header)).toBe(
      "Parks-St._John's_(North)_#1_&_~more~_50%_off.geojson"
    );
  });

  it("drops text direction overrides, which can make a name read backwards", () => {
    for (const control of ["\u202a", "\u202b", "\u202c", "\u202d", "\u202e", "\u2066", "\u2067", "\u2068", "\u2069"]) {
      expect(filenameFromDisposition(attachmentDisposition(`Parks-a${control}b.geojson`))).toBe(
        "Parks-a_b.geojson"
      );
    }
  });

  it("survives a lone surrogate", () => {
    expect(() => attachmentDisposition("Parks-\ud800.geojson")).not.toThrow();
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

  it("keeps every script in filename*, joiners and vowel signs included", () => {
    for (const area of ["मुंबई", "กรุงเทพ", "தமிழ்நாடு", "ශ්\u200dරී", "می\u200cبد", "കൊച്ചി"]) {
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
