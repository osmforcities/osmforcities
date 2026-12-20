import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";
import { SECOND_MS, MINUTE_MS } from "./src/lib/time";
import { HUMAN_CHECK_PASSES_SECRET_KEY, HUMAN_CHECK_PASSES_SITE_KEY } from "./tests/utils/human-check";

// Same .env.test the servers load, so specs read secrets instead of copying them
loadEnvConfig(process.cwd());

// Opt-in, run by hand: the :3100 server talks to a real overpass-pmtiler
// checkout instead of its mock tiler (tests/tiler/smoke.spec.ts)
const pmtilerSmoke = process.env.PMTILER_SMOKE === "1";
const PMTILER_SMOKE_PORT = 8199; // off the tiler's default 8099
if (pmtilerSmoke && !process.env.PMTILER_DIR) {
  throw new Error("PMTILER_SMOKE=1 needs PMTILER_DIR (an overpass-pmtiler checkout)");
}


// CI runs one project per job: skip the dev server the other project needs
const e2eProject = process.env.E2E_PROJECT;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // 1 worker everywhere: cleanupTestUser (tests/utils/auth.ts) deletes ALL
  // unsaved datasets (datasets have no creator to scope by), so concurrent
  // workers delete each other's freshly-created test data. CI parallelism
  // comes from the shard matrix in .github/workflows/tests.yml instead.
  workers: 1,
  timeout: MINUTE_MS,
  expect: {
    timeout: 30 * SECOND_MS,
  },
  use: {
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    baseURL: "http://localhost:3000",
    // Headless Chromium has no GPU: without software WebGL the map never starts
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  projects: [
    {
      name: "chromium",
      testIgnore: "tiler/**",
      use: {
        ...devices["Desktop Chrome"],
      },
    },
    {
      // Same test DB as chromium, so this relies on the 1 CI worker too
      name: "tiler",
      testDir: "./tests/tiler",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: "http://localhost:3100",
      },
    },
  ],
  webServer: [
    ...(e2eProject === "tiler" ? [] : [{
      command: "NODE_ENV=test ENABLE_TEST_AUTH=true pnpm dev",
      url: "http://localhost:3000",
      reuseExistingServer: true,
      timeout: 2 * MINUTE_MS,
      stdout: "pipe" as const,
      stderr: "pipe" as const,
      env: {
        OVERPASS_API_URL: "http://localhost:3000/api/mock-overpass",
        NOMINATIM_API_URL: "http://localhost:3000/api/mock-nominatim",
        NOMINATIM_SEARCH_INTERVAL_MS: "0",
        TILER_URL: "http://localhost:3000/api/mock-tiler",
        TILES_DIR: "./data/tiles-test-chromium",
        EMAIL_DISABLE: "true",
      },
    }]),
    ...(e2eProject === "chromium" ? [] : [{
      // Mock tiler and mock Overpass state live in this server's memory
      command: "NODE_ENV=test ENABLE_TEST_AUTH=true pnpm dev -p 3100",
      url: "http://localhost:3100",
      // A running :3100 points at the mock tiler
      reuseExistingServer: !pmtilerSmoke,
      timeout: 2 * MINUTE_MS,
      stdout: "pipe" as const,
      stderr: "pipe" as const,
      env: {
        NEXT_DIST_DIR: ".next-tiler",
        OVERPASS_API_URL: "http://localhost:3100/api/mock-overpass",
        NOMINATIM_API_URL: "http://localhost:3100/api/mock-nominatim",
        NOMINATIM_SEARCH_INTERVAL_MS: "0",
        TILER_URL: pmtilerSmoke
          ? `http://127.0.0.1:${PMTILER_SMOKE_PORT}`
          : "http://localhost:3100/api/mock-tiler",
        TILES_DIR: "./data/tiles-test", // data/ is gitignored
        PUBLIC_DATASETS: "true",
        // public-datasets.spec ages every other row, then uses this one creation up
        ANON_DATASET_CREATE_PER_HOUR: "1",
        TURNSTILE_SITE_KEY: HUMAN_CHECK_PASSES_SITE_KEY,
        TURNSTILE_SECRET_KEY: HUMAN_CHECK_PASSES_SECRET_KEY,
        // next dev runs as development whatever NODE_ENV says, so sendEmail's
        // test no-op never applies: without this a map-ready mail throws
        EMAIL_DISABLE: "true",
        ...(pmtilerSmoke && {
          MOCK_OVERPASS_DATA_FILE: `${process.env.PMTILER_DIR}/fixtures/delft-parks.json`,
        }),
      },
    }]),
    ...(pmtilerSmoke
      ? [
          {
            // Fetches from the :3100 mock Overpass: no tunnel, no live OSM
            command: `python3 "${process.env.PMTILER_DIR}/pmtiler.py"`,
            url: `http://127.0.0.1:${PMTILER_SMOKE_PORT}/status`,
            stdout: "pipe" as const,
            env: {
              PMTILER_PORT: String(PMTILER_SMOKE_PORT),
              PMTILER_SPOOL: "./data/pmtiler-smoke-spool",
              PMTILER_OVERPASS: "http://localhost:3100/api/mock-overpass",
            },
          },
        ]
      : []),
  ],
  globalSetup: require.resolve("./tests/global-setup.ts"),
  globalTeardown: require.resolve("./tests/global-teardown.ts"),
  testMatch: "**/*.spec.ts",
});
