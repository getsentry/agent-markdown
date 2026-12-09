# @sentry/agent-markdown

Decides whether a page URL should answer with HTML or Markdown, using one rule and one list of AI agent user agents that every Sentry site shares. It also builds and sends the report of each visit to Profound, so every site reports the same fields the same way.

Your site still routes the request, serves the Markdown and keeps the report running after the response.

```sh
pnpm add @sentry/agent-markdown
```

```ts
import { decideFormat, markdownHeaders } from "@sentry/agent-markdown";

const decision = decideFormat(request);
// { format: "markdown", reason: "agent", agent: { token: "ClaudeBot", provider: "Anthropic", kind: "training-crawler" }, vary: "Accept, User-Agent" }

if (decision.format === "markdown") {
  // Serve your Markdown with these headers.
  markdownHeaders(decision); // { Vary: "Accept, User-Agent" }
}
```

`decideFormat` takes a standard `Request`, a `Headers`, or the three values it reads: `{ userAgent, accept, secFetchDest }`.

## The rule

The first line that fits decides.

1. **An in-app browser is never an agent.** The Claude and Cursor desktop apps and the Gemini iOS app put their name in the user agent, but a person is reading the page.
2. **A request with `Sec-Fetch-Dest: empty` is never an agent.** Browsers send it on a page's own `fetch()`, such as the Next.js router loading the next page. Markdown would break the navigation. `Sec-Fetch-Dest: document` is not treated as a sign of a browser, because PerplexityBot sends it on every request.
3. **An `Accept` header that ranks one format above the other decides, for known agents too.** Markdown is `text/markdown` or `text/x-markdown`; HTML is `text/html` or `application/xhtml+xml`. A tie goes to Markdown. Wildcards such as `*/*` count for neither. `text/plain` is not Markdown, because Axios sends it by default. ChatGPT-User and PerplexityBot send a browser's `Accept` header, which ranks HTML first, so they get HTML. This is what [Vercel](https://vercel.com/docs/agent-resources/markdown-access) and [Cloudflare](https://developers.cloudflare.com/fundamentals/reference/markdown-for-agents/) do.
4. **A known AI agent whose `Accept` names neither format gets Markdown, unless it is a browser agent.** ClaudeBot and the Claude Code CLI send `*/*` or no `Accept` at all. A browser agent (`OAI-Operator`, `Google-Agent`, `OpenClaw`) drives a real browser and reads the page as a person does, so Markdown would break the page for it.
5. **A Markdown response sets `Vary: Accept, User-Agent`**, so a shared cache never gives the Markdown copy of a URL to a browser.

Lines 1 and 2 only stop a request from counting as an agent. A browser that asks for `text/markdown` itself still gets it under line 3.

## The decision

| Field | Meaning |
| --- | --- |
| `format` | `"markdown"` or `"html"` |
| `reason` | Why, for your logs. See below. |
| `agent` | The known agent that made the request, or `undefined`. Use it to count or report agent traffic. |
| `vary` | The `Vary` value. Set it on the Markdown response, and on the HTML response too where your framework lets you. |

| `reason` | Format | Meaning |
| --- | --- | --- |
| `agent` | Markdown | The user agent is a known AI agent, and `Accept` names neither format. |
| `accept` | either | The `Accept` header ranked one format above the other. |
| `browser-agent` | HTML | The user agent is a known browser agent, and `Accept` names neither format. |
| `in-app-browser` | HTML | The user agent holds an agent token, but it is an in-app browser. |
| `page-fetch` | HTML | The user agent holds an agent token, but the request is a page's own `fetch()`. |
| `default` | HTML | Not an agent, and `Accept` names neither format. |

`decision.agent` is set for every known agent, whatever format it got. It is never set for an in-app browser or a page's own `fetch()`. Use it to log or count agent traffic; `agent.kind` splits the count: a `user-fetcher` is a person waiting on an answer, a `training-crawler` is bulk collection.

## Reporting visits to Profound

Report every page view, people and agents alike, and let Profound classify the visitor. Sending only the visits your agent list knows hides every bot the list misses, and Profound's referral report needs people's visits.

```ts
import { isPageRequest, profoundEntry, sendToProfound } from "@sentry/agent-markdown";

if (isPageRequest(request)) {
  waitUntil(sendToProfound([profoundEntry(request, { host: "sentry.io" })], { token }));
}
```

| Function | Does |
| --- | --- |
| `isPageRequest(request)` | `true` for a `GET` or `HEAD` of a page, a Markdown file or `llms.txt`. `false` for files loaded with a page (scripts, images, `robots.txt`, XML sitemaps), for prefetches, and for a page's own `fetch()` (`Sec-Fetch-Dest: empty`). Next.js deletes its router headers before middleware runs, so a router prefetch and a router navigation look the same; neither is reported. Count people's in-site navigation with Plausible. |
| `profoundEntry(request, options)` | Builds one entry with the fields Profound takes, clipped to its limits. The IP is `X-Sentry-Connecting-IP`, set by sentry.io's nginx proxy, then `X-Real-IP`, then the first `X-Forwarded-For`. |
| `PROFOUND_LOGS_URL` | The endpoint `sendToProfound` posts to, for tests that stub `fetch`. |
| `sendToProfound(entries, { token })` | Posts the entries. The promise never rejects: a failure, including an entry Profound rejects in its 200 response, is logged as one JSON line with `event: "profound_log_failed"`. |

`profoundEntry` options:

| Option | Default | Set it when |
| --- | --- | --- |
| `host` | The request URL's host | The site sits behind a proxy. Profound files a visit under its host and drops a host it doesn't track: sentry.io's nginx forwards with `Host: marketing-sites-web.sentry.dev`, so sentry.io pages must pass `"sentry.io"`. |
| `ip` | `X-Sentry-Connecting-IP`, then `X-Real-IP`, then `X-Forwarded-For` | The site has no proxy that overwrites `X-Sentry-Connecting-IP`: pass the address your host saw, such as `ipAddress(request)` from `@vercel/functions`. Otherwise a client can set the header and choose the IP Profound records. |
| `status` | `200` | Your site knows the page doesn't exist: pass `404`. Middleware runs before the page is found, so it can't see the final status. |
| `now` | The current time | Tests |

Your site keeps three things:

- **The token.** Read `PROFOUND_LOG_TOKEN` and send only in production, so previews don't count as visits.
- **Keeping the report running after the response.** Pass the promise to `waitUntil` from `@vercel/functions`, `event.waitUntil` or `after()` in Next.js, or `ctx.waitUntil` in a Worker.
- **One source per site.** A Vercel log drain to Profound counts the same visits again. Turn the drain off when the site reports for itself.

## The lists

[`DEFAULT_AGENTS`](src/agents.ts) holds 35 agents. Each has the `token` to look for in the user agent, its `provider`, and its `kind`:

| `kind` | What it does | Example |
| --- | --- | --- |
| `training-crawler` | Collects pages to train models | GPTBot, ClaudeBot |
| `search-crawler` | Builds a search index an assistant answers from | OAI-SearchBot, PerplexityBot |
| `user-fetcher` | Downloads one page for a person waiting on the answer | ChatGPT-User, Claude-User |
| `browser-agent` | Drives a real browser for a person and reads the page as a person does. Gets HTML by default. | Google-Agent |

A token matches case-insensitively anywhere in the user agent. When a user agent holds two tokens, the entry earlier in the list wins.

[`DEFAULT_IN_APP_BROWSERS`](src/agents.ts) holds the three apps from line 1 of the rule, each with a `name` and a `pattern`.

`detectAgent(userAgent)` returns the matching agent, or `undefined`. `acceptPreference(accept)` returns `"markdown"`, `"html"` or `"none"`.

### `OAI-Operator` almost never appears

The list has `OAI-Operator`, but don't expect it to match. In 14 days of docs.sentry.io logs, and in sentry.io's Vercel logs for November 25, 2026, not one request had it in its user agent. Profound counted about 3,665 sentry.io visits from it that same day.

ChatGPT's browser agent sends a plain Chrome user agent. It identifies itself with a `Signature-Agent: "https://chatgpt.com"` header and RFC 9421 signatures ([OpenAI's allowlisting guide](https://help.openai.com/en/articles/11845367-chatgpt-agent-allowlisting)). Profound attributes those visits by OpenAI's network, not by user agent ([crawler verification](https://docs.tryprofound.com/agent-analytics/crawler-verification)).

This package does not read `Signature-Agent`. Those visitors look like Chrome and get HTML, which is what a browser agent should get. It also means `decision.agent` does not count them.

## Changing the defaults

Pass options as the second argument of `decideFormat`. Each one exists because a Sentry site needs it.

### `agents` and `inAppBrowsers`: change the lists

Each option replaces a default list. Spread the default to add to it, filter it to remove from it, map it to change an entry's `kind`.

```ts
import { DEFAULT_AGENTS, DEFAULT_IN_APP_BROWSERS, decideFormat } from "@sentry/agent-markdown";

const agents = [
  ...DEFAULT_AGENTS.filter((agent) => agent.token !== "Bytespider"),
  { token: "KeenableBot", provider: "Keenable", kind: "search-crawler" },
] as const;

const inAppBrowsers = [...DEFAULT_IN_APP_BROWSERS, { name: "Some app", pattern: /\bSomeApp\// }];

decideFormat(request, { agents, inAppBrowsers });
```

docs.sentry.io matches broad names today, such as `cursor`, `codex` and `copilot`, and can keep them this way. If you add a name that an app's built-in browser also sends, add that app to `inAppBrowsers`.

### `policy: "accept-only"`: ignore the user agent

Only the `Accept` header picks the format, and `Vary` is `Accept`. This is for mcp.sentry.dev and cli.sentry.dev, which serve Markdown only to clients that ask for it. Known agents whose `Accept` names neither format, such as ClaudeBot, get HTML under this policy.

`Accept` is read as in line 3 of the rule, so a client that lists `text/markdown` below `text/html` gets HTML.

```ts
decideFormat(request, { policy: "accept-only" });
```

## Examples

### Next.js middleware

```ts
import { decideFormat, markdownHeaders } from "@sentry/agent-markdown";
import { type NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const decision = decideFormat(request);
  if (decision.format !== "markdown") {
    return NextResponse.next();
  }

  // Rewrite, so the agent keeps the page URL. This path is your site's own.
  const url = request.nextUrl.clone();
  url.pathname = `${url.pathname.replace(/\/$/, "")}.md`;
  return NextResponse.rewrite(url, { headers: markdownHeaders(decision) });
}
```

In Next.js 16 the file is `proxy.ts` and the function is `proxy`; the body is the same. Next.js replaces `Vary` on prerendered HTML pages, so set it on the Markdown response only.

### Hono

```ts
import { decideFormat, markdownHeaders } from "@sentry/agent-markdown";
import { Hono } from "hono";

const app = new Hono();

app.get("/", async (c, next) => {
  const decision = decideFormat(c.req.raw, { policy: "accept-only" });
  if (decision.format !== "markdown") {
    await next();
    // Both answers to this URL need `Vary`, or a cache can hand the HTML to a Markdown client.
    c.header("Vary", decision.vary, { append: true });
    return;
  }
  return c.text(homepageMarkdown(), 200, {
    "Content-Type": "text/markdown; charset=utf-8",
    ...markdownHeaders(decision),
  });
});
```

### Vercel Routing Middleware

In front of Astro or any other framework on Vercel.

```ts
import { decideFormat, isPageRequest, markdownHeaders, profoundEntry, sendToProfound } from "@sentry/agent-markdown";
import { rewrite, waitUntil } from "@vercel/functions";

export default function middleware(request: Request) {
  const token = process.env.PROFOUND_LOG_TOKEN;
  if (token && process.env.VERCEL_ENV === "production" && isPageRequest(request)) {
    waitUntil(sendToProfound([profoundEntry(request, { host: "sentry.io" })], { token }));
  }

  const decision = decideFormat(request);
  if (decision.format !== "markdown") {
    return;
  }

  // This path is your site's own: here /pricing and /pricing/ both map to /pricing/index.md.
  const url = new URL(request.url);
  const directory = url.pathname.replace(/\/?$/, "/");
  return rewrite(new URL(`${directory}index.md`, url), { headers: markdownHeaders(decision) });
}
```

## Where it runs

The package is ESM, has no dependencies, and touches nothing but strings and the standard `Request` and `Headers`. Its tests run in CI in three runtimes:

| Runtime | Used by |
| --- | --- |
| Node | Next.js middleware and `proxy.ts` |
| Vercel's Edge Runtime | Next.js middleware, and Vercel Routing Middleware in front of Astro |
| workerd | Hono on Cloudflare Workers |

## What it leaves to your site

- Routing and rewrites
- Generating and serving the Markdown, and `llms.txt`
- The Profound token, `waitUntil`, and whether a page exists. See [Reporting visits to Profound](#reporting-visits-to-profound).
- Framework adapters

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To propose an agent for the default list, open an issue with a real user agent string and where you saw it.

## License

[MIT](LICENSE)
