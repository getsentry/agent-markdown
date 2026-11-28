# @sentry/agent-markdown

Decides whether a page URL should answer with HTML or Markdown, using one rule and one list of AI agent user agents that every Sentry site shares.

It only makes the decision. Your site still routes the request and serves the Markdown.

```sh
pnpm add @sentry/agent-markdown
```

```ts
import { decideFormat, markdownHeaders } from "@sentry/agent-markdown";

const decision = decideFormat(request);
// { format: "markdown", reason: "agent", agent: { token: "ChatGPT-User", provider: "OpenAI", kind: "user-fetcher" }, vary: "Accept, User-Agent" }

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
3. **A known AI agent gets Markdown, whatever its `Accept` header says, unless it is a browser agent.** ChatGPT-User and PerplexityBot send a browser's `Accept` header that asks for HTML. Vercel's guidance, and `@vercel/agent-readability`, give those agents HTML. We don't: following that guidance cost docs.sentry.io about 4,400 ChatGPT Markdown visits a day. A browser agent (`OAI-Operator`, `Google-Agent`, `OpenClaw`) drives a real browser and reads the page as a person does, so Markdown would break the page for it. It falls to line 4.
4. **Anyone else gets Markdown when `Accept` ranks it at or above HTML.** Markdown is `text/markdown` or `text/x-markdown`; HTML is `text/html` or `application/xhtml+xml`. A tie goes to Markdown. Wildcards such as `*/*` count for neither. `text/plain` is not Markdown, because Axios sends it by default.
5. **A Markdown response sets `Vary: Accept, User-Agent`**, so a shared cache never gives the Markdown copy of a URL to a browser.

Lines 1 and 2 only stop a request from counting as an agent. A browser that asks for `text/markdown` itself still gets it under line 4.

## The decision

| Field | Meaning |
| --- | --- |
| `format` | `"markdown"` or `"html"` |
| `reason` | Why, for your logs. See below. |
| `agent` | The known agent that made the request, or `undefined`. Use it to count or report agent traffic. |
| `vary` | The `Vary` value. Set it on the Markdown response, and on the HTML response too where your framework lets you. |

| `reason` | Format | Meaning |
| --- | --- | --- |
| `agent` | Markdown | The user agent is a known AI agent. |
| `accept` | either | The `Accept` header ranked one format above the other. |
| `browser-agent` | HTML | The user agent is a known browser agent, and `Accept` did not ask for Markdown. |
| `in-app-browser` | HTML | The user agent holds an agent token, but it is an in-app browser. |
| `page-fetch` | HTML | The user agent holds an agent token, but the request is a page's own `fetch()`. |
| `default` | HTML | Not an agent, and `Accept` names neither format. |

### Reporting agent traffic

`decision.agent` is set for every known agent, whatever format it got. It is never set for an in-app browser or a page's own `fetch()`. So it answers "should this visit be reported?" the same way on every site.

```ts
const decision = decideFormat(request);

// Before you branch on the format, so an agent that gets HTML is counted too.
if (decision.agent) {
  reportAgentVisit(request, decision.agent); // your site's own code, for example a call to Profound
}
```

`agent.kind` splits the count: a `user-fetcher` is a person waiting on an answer, a `training-crawler` is bulk collection.

The package does not send the report. That needs a token, the client's IP address and a way to keep working after the response is sent, and each of those differs by framework and host.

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

Only the `Accept` header picks the format, and `Vary` is `Accept`. This is for mcp.sentry.dev and cli.sentry.dev, which serve Markdown only to clients that ask for it. ChatGPT-User and PerplexityBot get HTML under this policy.

`Accept` is read as in line 4 of the rule, so a client that lists `text/markdown` below `text/html` gets HTML.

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
import { decideFormat, markdownHeaders } from "@sentry/agent-markdown";
import { rewrite } from "@vercel/functions";

export default function middleware(request: Request) {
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
- Sending agent traffic to a reporting service such as Profound. The package only says [which visits to report](#reporting-agent-traffic).
- Framework adapters

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To propose an agent for the default list, open an issue with a real user agent string and where you saw it.

## License

[MIT](LICENSE)
