import { readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { load } from "js-yaml";
import createNextIntlPlugin from "next-intl/plugin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const commitHash =
  [
    process.env.COMMIT_HASH,
    process.env.VERCEL_GIT_COMMIT_SHA,
    process.env.GITHUB_SHA,
  ].find((value) => value && value !== "undefined") ?? "unknown";

const nextConfig = {
  outputFileTracingRoot: __dirname,
  // Set by the Playwright tiler server (a second `next dev` cannot share .next)
  // and by deploys, which build into .next-build while the live server keeps .next
  distDir: process.env.NEXT_DIST_DIR || ".next",
  env: {
    COMMIT_HASH: commitHash,
  },
  // The template icon sprite is named after its content hash (pnpm generate-icons)
  async headers() {
    return [
      {
        source: "/template-icons/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
  async redirects() {
    const { replacedBy } = load(readFileSync(path.join(__dirname, "prisma/templates.yml"), "utf8"));
    return [
      ...Object.entries(replacedBy).map(([oldId, newId]) => ({
        source: `/:locale/area/:areaId/dataset/${oldId}`,
        destination: `/:locale/area/:areaId/dataset/${newId}`,
        permanent: true,
      })),
      // Retired topic, split into education and culture-religion
      {
        source: "/:locale/area/:areaId/topics/education-culture/:category*",
        destination: "/:locale/area/:areaId",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return {
      // redirect() keeps its HTTP status only outside a Suspense boundary, and the area page has one
      beforeFiles: [
        {
          source: "/:locale/area/:areaId",
          has: [{ type: "query", key: "category" }],
          destination: "/:locale/area/:areaId/templates",
        },
      ],
    };
  },
};

const withNextIntl = createNextIntlPlugin({
  experimental: {
    createMessagesDeclaration: "./messages/en.json",
  },
});

export default withNextIntl(nextConfig);
