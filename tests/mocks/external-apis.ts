import { Page, Route } from "@playwright/test";

export function setupGlobalApiMocks(page: Page) {
  page.route("**/tiles.openfreemap.org/**", (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    })
  );
}
