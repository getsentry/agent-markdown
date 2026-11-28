import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// The same tests run in every runtime the Sentry sites use: Node (Next.js
// middleware and proxy.ts), Vercel's Edge Runtime (Next.js middleware and Vercel
// Routing Middleware) and workerd (Hono on Cloudflare Workers).
const include = ["test/**/*.test.ts"];

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", include, environment: "node" } },
      { test: { name: "edge-runtime", include, environment: "edge-runtime" } },
      {
        plugins: [cloudflareTest({ miniflare: { compatibilityDate: "2026-11-01" } })],
        test: { name: "workerd", include },
      },
    ],
  },
});
