import { describe, expect, it } from "vitest";
import {
  DEFAULT_AGENTS,
  type Format,
  type Reason,
  decideFormat,
  markdownHeaders,
} from "../src/index.js";

// Headers as the real clients send them. The in-app browser, Google-GeminiNotebook,
// Google-Agent, DuckAssistBot, Amzn-User and OpenClaw rows are from the docs.sentry.io request logs.
const BROWSER_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7";
const CHATGPT_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.9";
const ELECTRON_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/jxl,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7";
const WEBKIT_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

const CHATGPT_USER =
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot";
const CLAUDE_CODE_WEBFETCH = "Claude-User (claude-code/2.1.331; +https://support.anthropic.com/)";
const KEENABLE_BOT =
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; KeenableBot/1.0; +https://keenable.ai/bot)";
const KEENABLE_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,text/markdown;q=0.7,text/plain;q=0.6,text/csv;q=0.6,*/*;q=0.5";
const GOOGLE_AGENT = "Mozilla/5.0 (compatible; Google-Agent; +http://www.google.com/bot.html)";
const CLAUDE_DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Claude/6.28899.6 Chrome/156.0.8078.100 Safari/537.36";
const CLAUDE_DESKTOP_ELECTRON =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Claude/6.28899.6 Chrome/156.0.8078.100 Electron/45.3.3 Safari/537.36 MSIX";
const CURSOR =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Cursor/3.32.4 Chrome/150.0.7871.250 Electron/43.8.9 Safari/537.36";
const GEMINI_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 GoogleWv/1.0 (WKWebView) GeminiiOS/1.2026.4570305";

const IN_APP_BROWSERS = [
  { name: "Claude desktop", userAgent: CLAUDE_DESKTOP, accept: ELECTRON_ACCEPT },
  { name: "Claude desktop (Electron)", userAgent: CLAUDE_DESKTOP_ELECTRON, accept: ELECTRON_ACCEPT },
  { name: "Cursor", userAgent: CURSOR, accept: ELECTRON_ACCEPT },
  { name: "Gemini for iOS", userAgent: GEMINI_IOS, accept: WEBKIT_ACCEPT },
];

interface RealRequest {
  client: string;
  headers: Record<string, string>;
  format: Format;
  reason: Reason;
  agent: string | undefined;
}

function request(headers: Record<string, string>): Request {
  return new Request("https://docs.sentry.io/platforms/javascript/", { headers });
}

describe("real requests, default rule", () => {
  it.each<RealRequest>([
    {
      client: "ChatGPT-User, which asks for HTML",
      headers: { "User-Agent": CHATGPT_USER, Accept: CHATGPT_ACCEPT },
      format: "html",
      reason: "accept",
      agent: "ChatGPT-User",
    },
    {
      client: "PerplexityBot, which asks for HTML and says it is loading a document",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
        Accept: WEBKIT_ACCEPT,
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
      },
      format: "html",
      reason: "accept",
      agent: "PerplexityBot",
    },
    {
      client: "Claude Code WebFetch",
      headers: { "User-Agent": CLAUDE_CODE_WEBFETCH, Accept: "text/markdown, text/html, */*" },
      format: "markdown",
      reason: "accept",
      agent: "Claude-User",
    },
    {
      client: "Claude Code CLI",
      headers: { "User-Agent": "claude-code/2.1.131 (cli)" },
      format: "markdown",
      reason: "agent",
      agent: "Claude-Code",
    },
    {
      client: "ClaudeBot",
      headers: {
        "User-Agent":
          "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
        Accept: "*/*",
      },
      format: "markdown",
      reason: "agent",
      agent: "ClaudeBot",
    },
    {
      client: "Google-GeminiNotebook",
      headers: { "User-Agent": "Google-GeminiNotebook", Accept: "*/*" },
      format: "markdown",
      reason: "agent",
      agent: "Google-GeminiNotebook",
    },
    {
      client: "DuckAssistBot",
      headers: {
        "User-Agent": "DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)",
        Accept: "*/*",
      },
      format: "markdown",
      reason: "agent",
      agent: "DuckAssistBot",
    },
    {
      client: "Amzn-User, which asks for HTML",
      headers: {
        "User-Agent": "Amzn-User",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf;q=0.9,*/*;q=0.8",
      },
      format: "html",
      reason: "accept",
      agent: "Amzn-User",
    },
    {
      client: "Google-Agent, a browser agent",
      headers: { "User-Agent": GOOGLE_AGENT, Accept: WEBKIT_ACCEPT },
      format: "html",
      reason: "accept",
      agent: "Google-Agent",
    },
    {
      client: "Google-Agent asking for Markdown",
      headers: { "User-Agent": GOOGLE_AGENT, Accept: "text/markdown, text/html;q=0.9, */*;q=0.8" },
      format: "markdown",
      reason: "accept",
      agent: "Google-Agent",
    },
    {
      client: "a script named after OpenClaw, which is listed as a browser agent",
      headers: { "User-Agent": "OpenClaw-KB-Enrichment/1.0", Accept: "*/*" },
      format: "html",
      reason: "browser-agent",
      agent: "OpenClaw",
    },
    {
      client: "KeenableBot, which is not on the list and ranks HTML first",
      headers: { "User-Agent": KEENABLE_BOT, Accept: KEENABLE_ACCEPT },
      format: "html",
      reason: "accept",
      agent: undefined,
    },
    ...IN_APP_BROWSERS.flatMap(({ name, userAgent, accept }): RealRequest[] => [
      {
        client: `${name} loading a page`,
        headers: { "User-Agent": userAgent, Accept: accept, "Sec-Fetch-Dest": "document" },
        format: "html",
        reason: "accept",
        agent: undefined,
      },
      {
        client: `${name} router fetching the next page`,
        headers: { "User-Agent": userAgent, Accept: "*/*", "Sec-Fetch-Dest": "empty" },
        format: "html",
        reason: "default",
        agent: undefined,
      },
    ]),
    {
      client: "desktop Chrome",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: BROWSER_ACCEPT,
        "Sec-Fetch-Dest": "document",
      },
      format: "html",
      reason: "accept",
      agent: undefined,
    },
    {
      client: "curl asking for Markdown",
      headers: { "User-Agent": "curl/8.7.1", Accept: "text/markdown" },
      format: "markdown",
      reason: "accept",
      agent: undefined,
    },
    {
      client: "Axios with its default Accept",
      headers: { "User-Agent": "axios/1.7.9", Accept: "application/json, text/plain, */*" },
      format: "html",
      reason: "default",
      agent: undefined,
    },
  ])("$client gets $format", ({ headers, format, reason, agent }) => {
    const decision = decideFormat(request(headers));

    expect({ format: decision.format, reason: decision.reason, agent: decision.agent?.token }).toEqual({
      format,
      reason,
      agent,
    });
    expect(markdownHeaders(decision)).toEqual({ Vary: "Accept, User-Agent" });
  });
});

describe("extension points", () => {
  // docs.sentry.io matches broad names today, which also match the apps people read docs in.
  const docsAgents = [
    ...DEFAULT_AGENTS,
    { token: "Claude", provider: "Anthropic", kind: "user-fetcher" },
    { token: "Cursor", provider: "Cursor", kind: "user-fetcher" },
    { token: "Gemini", provider: "Google", kind: "user-fetcher" },
  ] as const;

  it.each(IN_APP_BROWSERS)("keeps $name on HTML when a site adds broad agent names", ({ userAgent, accept }) => {
    const pageLoad = decideFormat(
      request({ "User-Agent": userAgent, Accept: accept, "Sec-Fetch-Dest": "document" }),
      { agents: docsAgents },
    );

    const routerFetch = decideFormat(request({ "User-Agent": userAgent, Accept: "*/*" }), { agents: docsAgents });

    expect(pageLoad).toMatchObject({ format: "html", agent: undefined });
    expect(routerFetch).toMatchObject({ format: "html", reason: "in-app-browser", agent: undefined });
  });

  it("keeps a page's own fetch on page data in an app missing from the in-app browser list", () => {
    const routerFetch = decideFormat(
      request({ "User-Agent": GEMINI_IOS, Accept: "*/*", "Sec-Fetch-Dest": "empty" }),
      { agents: docsAgents, inAppBrowsers: [] },
    );

    expect(routerFetch).toMatchObject({ format: "html", reason: "page-fetch", agent: undefined });
  });

  it("serves Markdown to a bot a site adds to the list", () => {
    const decision = decideFormat(request({ "User-Agent": KEENABLE_BOT, Accept: "*/*" }), {
      agents: [...DEFAULT_AGENTS, { token: "KeenableBot", provider: "Keenable", kind: "search-crawler" }],
    });

    expect(decision).toMatchObject({ format: "markdown", reason: "agent" });
  });

  it("lets only Accept pick the format under the accept-only policy (mcp.sentry.dev)", () => {
    const chatgpt = decideFormat(request({ "User-Agent": CHATGPT_USER, Accept: CHATGPT_ACCEPT }), {
      policy: "accept-only",
    });
    const claudeCode = decideFormat(
      request({ "User-Agent": CLAUDE_CODE_WEBFETCH, Accept: "text/markdown, text/html, */*" }),
      { policy: "accept-only" },
    );

    // Ranks Markdown below HTML. mcp.sentry.dev's own check, "Accept includes text/markdown", gave it Markdown.
    const keenable = decideFormat(request({ "User-Agent": KEENABLE_BOT, Accept: KEENABLE_ACCEPT }), {
      policy: "accept-only",
    });

    expect(chatgpt).toMatchObject({ format: "html", reason: "accept" });
    expect(claudeCode).toMatchObject({ format: "markdown", reason: "accept" });
    expect(keenable).toMatchObject({ format: "html", reason: "accept" });
    expect(markdownHeaders(claudeCode)).toEqual({ Vary: "Accept" });
  });
});
