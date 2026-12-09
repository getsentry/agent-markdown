import { afterEach, describe, expect, it, vi } from "vitest";
import { PROFOUND_LOGS_URL, isPageRequest, profoundEntry, sendToProfound } from "../src/index.js";

const CLAUDE_CODE_WEBFETCH = "Claude-User (claude-code/2.1.331; +https://support.anthropic.com/)";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function visit(url: string, headers: Record<string, string> = {}, method = "GET") {
  return new Request(url, { method, headers });
}

describe("isPageRequest", () => {
  it.each([
    { what: "a page", request: visit("https://sentry.io/pricing/"), page: true },
    { what: "a HEAD for a page", request: visit("https://sentry.io/pricing/", {}, "HEAD"), page: true },
    { what: "a Markdown page", request: visit("https://sentry.io/pricing/index.md"), page: true },
    { what: "llms.txt", request: visit("https://docs.sentry.io/llms.txt"), page: true },
    ...[
      "/platforms/javascript/guides/aws-lambda/install/npm__v9.x",
      "/platforms/javascript/guides/sveltekit/manual-setup__v10.7.0",
      "/platforms/python/configuration/draining__v1.x",
    ].map((path) => ({ what: `the versioned docs page ${path}`, request: visit(`https://docs.sentry.io${path}`), page: true })),
    {
      what: "a Next.js router prefetch, whose router headers Next.js deletes before middleware",
      request: visit("https://docs.sentry.io/product/issues/", { "Sec-Fetch-Dest": "empty", "Sec-Fetch-Mode": "cors" }),
      page: false,
    },
    { what: "a form post", request: visit("https://sentry.io/signup/", {}, "POST"), page: false },
    { what: "a script", request: visit("https://sentry.io/_astro/Footer.Sfe2aZmD.js"), page: false },
    { what: "robots.txt", request: visit("https://sentry.io/robots.txt"), page: false },
    { what: "an XML sitemap", request: visit("https://sentry.io/sitemap-index.xml"), page: false },
    {
      what: "a browser prefetch",
      request: visit("https://sentry.io/pricing/", { "Sec-Purpose": "prefetch" }),
      page: false,
    },
    {
      what: "a Next.js router prefetch",
      request: visit("https://docs.sentry.io/product/issues/", { "Next-Router-Prefetch": "1" }),
      page: false,
    },
  ])("$what: $page", ({ request, page }) => {
    expect(isPageRequest(request)).toBe(page);
  });
});

describe("profoundEntry", () => {
  it("reports a visit through sentry.io's nginx proxy with the public host and the visitor's IP", () => {
    const request = visit("https://marketing-sites-web.sentry.dev/pricing/?utm_source=chatgpt.com", {
      "User-Agent": CLAUDE_CODE_WEBFETCH,
      "X-Sentry-Connecting-IP": "203.0.113.7",
      "X-Real-IP": "35.190.0.1",
      Referer: "https://chatgpt.com/",
    });

    const entry = profoundEntry(request, { host: "sentry.io", now: new Date("2026-12-08T12:00:00Z") });

    expect(entry).toEqual({
      timestamp: "2026-12-08T12:00:00.000Z",
      method: "GET",
      host: "sentry.io",
      path: "/pricing/",
      status_code: 200,
      ip: "203.0.113.7",
      user_agent: CLAUDE_CODE_WEBFETCH,
      query_params: { utm_source: "chatgpt.com" },
      referer: "https://chatgpt.com/",
    });
  });

  it("records the IP the site passes instead of a header the client sent", () => {
    const request = visit("https://docs.sentry.io/product/issues/", {
      "User-Agent": CLAUDE_CODE_WEBFETCH,
      "X-Sentry-Connecting-IP": "8.8.8.8",
    });

    expect(profoundEntry(request, { ip: "198.51.100.4" }).ip).toBe("198.51.100.4");
  });

  it("reports a direct visit with the request's own host, and a missing page as 404", () => {
    const request = visit("https://docs.sentry.io/product/missing/", { "User-Agent": CHROME, "X-Real-IP": "198.51.100.4" });

    const entry = profoundEntry(request, { status: 404 });

    expect(entry).toMatchObject({ host: "docs.sentry.io", path: "/product/missing/", status_code: 404, ip: "198.51.100.4" });
    expect(entry).not.toHaveProperty("query_params");
    expect(entry).not.toHaveProperty("referer");
  });
});

describe("sendToProfound", () => {
  afterEach(() => vi.restoreAllMocks());

  const entry = profoundEntry(visit("https://sentry.io/pricing/", { "User-Agent": CLAUDE_CODE_WEBFETCH }), {
    host: "sentry.io",
  });

  it("posts the entries with the site's token", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "accepted", errors: [] })));

    await sendToProfound([entry], { token: "bot_test", fetch });

    expect(fetch).toHaveBeenCalledWith(PROFOUND_LOGS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": "bot_test" },
      body: JSON.stringify([entry]),
    });
  });

  it.each([
    {
      failure: "an entry Profound rejects",
      fetch: () => Promise.resolve(new Response(JSON.stringify({ errors: ["Invalid log format: ip"] }))),
      logged: { event: "profound_log_failed", status: 200, errors: ["Invalid log format: ip"] },
    },
    {
      failure: "a network error",
      fetch: () => Promise.reject(new Error("network down")),
      logged: { event: "profound_log_failed", error: "Error: network down" },
    },
  ])("logs $failure and resolves", async ({ fetch, logged }) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(sendToProfound([entry], { token: "bot_test", fetch })).resolves.toBeUndefined();

    expect(JSON.parse(String(error.mock.calls[0]?.[0]))).toEqual(logged);
  });
});
