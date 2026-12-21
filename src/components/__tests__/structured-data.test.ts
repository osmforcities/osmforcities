import { describe, expect, it, vi } from "vitest";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StructuredData } from "../structured-data";

// The unit project compiles .tsx with the classic JSX runtime
vi.stubGlobal("React", React);

describe("StructuredData", () => {
  it("escapes every < so an OSM name cannot break out of the script tag", () => {
    const name = "x<!--<script></script>";
    const html = renderToStaticMarkup(
      createElement(StructuredData, {
        schema: { "@context": "https://schema.org", "@type": "Place", name },
      })
    );
    const body = html.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "");

    expect(body).not.toContain("<");
    expect(JSON.parse(body).name).toBe(name);
  });
});
