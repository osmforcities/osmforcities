import { describe, it, expect } from "vitest";
import { emailButton, emailListItem, emailParagraph, renderEmail } from "../email-layout";

const url = "https://osmforcities.org/en/area/1/dataset/schools";

describe("renderEmail", () => {
  it("wraps heading, body and footer in the card with lang and dir", () => {
    const { html } = renderEmail({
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

  it("sets dir rtl and right alignment for a right-to-left locale", () => {
    const { html } = renderEmail({ locale: "ar", heading: "عنوان", body: emailParagraph("نص.") });

    expect(html).toContain('lang="ar" dir="rtl"');
    expect(html).toContain("text-align: right;");
  });

  it("prints a button as label and URL in plain text", () => {
    const { text } = renderEmail({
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
      locale: "en",
      heading: "Heading",
      body: emailParagraph("Only in HTML.", { skipInPlainText: true }),
    });

    expect(html).toContain("Only in HTML.");
    expect(text).not.toContain("Only in HTML.");
  });
});

describe("emailListItem", () => {
  const item = emailListItem({
    link: { url, action: "Open" },
    iconUrl: "https://osmforcities.org/email-icons/schools.png",
    title: "Schools",
    subtitle: "Amsterdam",
    stats: [{ iconUrl: "https://osmforcities.org/email-icons/glyph-features.png", text: "1,284 features" }],
  });

  it("floats text and action as aligned tables so the action wraps under the stats on narrow screens", () => {
    expect(item).toMatch(/<table role="presentation" align="left"[^>]*>.*Schools.*1,284 features.*<\/table><table class="html-only" role="presentation" align="right"/);
    expect(item).not.toContain("@media");
  });
});
