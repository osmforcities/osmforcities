import { describe, it, expect } from "vitest";
import { emailButton, emailParagraph, renderEmail } from "../email-layout";

const url = "https://osmforcities.org/en/area/1/dataset/schools";

describe("renderEmail", () => {
  it("wraps heading, body and footer in the card with lang and dir", () => {
    const { html } = renderEmail({
      brandName: "OSM for Cities",
      locale: "pt-BR",
      heading: "Título",
      body: emailParagraph("Corpo."),
      footer: ["Rodapé."],
    });

    expect(html).toContain('lang="pt-BR" dir="ltr"');
    expect(html).toContain("text-align: left;");
    expect(html).toMatch(/<h1[^>]*>Título<\/h1>/);
    expect(html).toContain("Corpo.");
    expect(html).toContain("Rodapé.");
  });

  it("shows the logo and name above the card, left out of plain text", () => {
    const { html, text } = renderEmail({ locale: "en", brandName: "OSM for Cities", heading: "Heading", body: "" });

    expect(html).toMatch(/<img src="[^"]+\/email-logo\.png"[^>]*alt=""/);
    expect(html).toContain(">OSM for Cities</span>");
    expect(text).not.toContain("OSM for Cities");
  });

  it("sets dir rtl and right alignment for a right-to-left locale", () => {
    const { html } = renderEmail({ locale: "ar", brandName: "OSM for Cities", heading: "عنوان", body: emailParagraph("نص.") });

    expect(html).toContain('lang="ar" dir="rtl"');
    expect(html).toContain("text-align: right;");
  });

  it("prints a button as label and URL in plain text", () => {
    const { text } = renderEmail({
      brandName: "OSM for Cities",
      locale: "en",
      heading: "Heading",
      body: emailButton(url, "Open the map"),
    });

    expect(text).toContain(`Open the map [${url}]`);
    expect(text).toContain("Heading");
    expect(text).not.toContain("HEADING");
  });

  it("leaves skipInPlainText paragraphs out of plain text", () => {
    const { html, text } = renderEmail({
      brandName: "OSM for Cities",
      locale: "en",
      heading: "Heading",
      body: emailParagraph("Only in HTML.", { skipInPlainText: true }),
    });

    expect(html).toContain("Only in HTML.");
    expect(text).not.toContain("Only in HTML.");
  });
});
