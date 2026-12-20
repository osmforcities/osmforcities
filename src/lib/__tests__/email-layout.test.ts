import { describe, it, expect } from "vitest";
import { emailButton, emailListItem, emailParagraph, renderEmail } from "../email-layout";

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

describe("emailListItem", () => {
  const row = (dir: "ltr" | "rtl") =>
    emailListItem({
      link: { url, action: "Open" },
      iconUrl: "https://osmforcities.org/email-icons/schools.png",
      title: "Schools",
      subtitle: "Amsterdam",
      stats: [{ iconUrl: "https://osmforcities.org/email-icons/glyph-features.png", text: "1,284 features" }],
      warning: { iconUrl: "https://osmforcities.org/email-icons/glyph-alert.png", title: "Removed", body: "Gone." },
      dir,
    });

  it("floats text and action as aligned tables so the action wraps under the stats on narrow screens", () => {
    expect(row("ltr")).toMatch(/<table role="presentation" align="left"[^>]*>.*Schools.*1,284 features.*<\/table><table class="html-only" role="presentation" align="right"/);
    expect(row("ltr")).not.toContain("@media");
  });

  it("puts each gap on the end side of the tile and icons, and the start side of the action, in LTR", () => {
    const html = row("ltr");
    expect(html).toContain('width="40" style="padding: 0 12px 0 0;"');
    expect(html).toContain("vertical-align: -2px; margin: 0 6px 0 0;");
    expect(html).toContain("vertical-align: -3px; margin: 0 6px 0 0;");
    expect(html).toContain("border-left: 4px solid");
    expect(html).toContain("padding: 4px 0 0 12px; white-space: nowrap;");
  });

  it("mirrors every gap and alignment in RTL", () => {
    const html = row("rtl");
    expect(html).toContain('width="40" style="padding: 0 0 0 12px;"');
    expect(html).toContain("vertical-align: -2px; margin: 0 0 0 6px;");
    expect(html).toContain("vertical-align: -3px; margin: 0 0 0 6px;");
    expect(html).toContain("border-right: 4px solid");
    expect(html).toContain("padding: 4px 12px 0 0; white-space: nowrap;");
    expect(html).toMatch(/<table role="presentation" align="right".*<table class="html-only" role="presentation" align="left"/);
  });
});
