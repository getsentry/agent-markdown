import { acceptPreference } from "./accept.js";
import { type Agent, type AgentLists, isInAppBrowser, matchAgentToken } from "./agents.js";

export type Format = "markdown" | "html";

/** Why a request got its format. Log it next to the format. */
export type Reason =
  /** Markdown: the user agent is a known AI agent. */
  | "agent"
  /** Either format: the `Accept` header ranked one above the other. */
  | "accept"
  /** HTML: the user agent holds an agent token, but it is an in-app browser. */
  | "in-app-browser"
  /** HTML: the user agent holds an agent token, but the request is a page's own `fetch()`. */
  | "page-fetch"
  /** HTML: not an agent, and `Accept` names neither format. */
  | "default"
  /** Either format: the site's `override` changed the decision. */
  | "override";

export interface Decision {
  readonly format: Format;
  readonly reason: Reason;
  /**
   * The known AI agent that made the request, whatever format it got. Never set
   * for an in-app browser or a page's own `fetch()`.
   */
  readonly agent: Agent | undefined;
  /** The request headers the format depends on, as a `Vary` header value. */
  readonly vary: string;
}

/** The three request headers a decision reads, for callers without a `Request`. */
export interface RequestSignals {
  readonly userAgent?: string | null;
  readonly accept?: string | null;
  readonly secFetchDest?: string | null;
}

/** A standard `Headers`, or anything else that reads a header by name. */
export interface HeadersLike {
  get(name: string): string | null;
}

/** A standard `Request`, including `NextRequest` and Hono's `c.req.raw`. */
export interface RequestLike {
  readonly headers: HeadersLike;
}

export interface Options extends AgentLists {
  /**
   * Which signal picks the format.
   *
   * - `agent-wins` (default): a known agent gets Markdown whatever its `Accept`
   *   says, and anyone else gets what `Accept` prefers.
   * - `accept-only`: only `Accept` picks the format, and the user agent is
   *   ignored. For mcp.sentry.dev and cli.sentry.dev, which serve Markdown only
   *   to clients that ask for `text/markdown`.
   */
  readonly policy?: "agent-wins" | "accept-only";
  /**
   * Called with the decision for each request. Return a format to force it, or
   * `undefined` to keep the decision.
   *
   * For sentry.io marketing pages, which give browser agents such as
   * `OAI-Operator` HTML on pages that register WebMCP tools.
   */
  readonly override?: (decision: Decision) => Format | undefined;
}

function readSignals(request: RequestLike | HeadersLike | RequestSignals): RequestSignals {
  if ("headers" in request) {
    return readSignals(request.headers);
  }
  if ("get" in request) {
    return {
      userAgent: request.get("user-agent"),
      accept: request.get("accept"),
      secFetchDest: request.get("sec-fetch-dest"),
    };
  }
  return request;
}

function negotiate(signals: RequestSignals, options: Options): Decision {
  const userAgent = signals.userAgent ?? "";
  const token = matchAgentToken(userAgent, options.agents);
  const inAppBrowser = isInAppBrowser(userAgent, options.inAppBrowsers);
  // Browsers mark a page's own fetch(), such as the Next.js router loading the
  // next page, `empty`. `document` proves nothing: PerplexityBot sends it.
  const pageFetch = signals.secFetchDest === "empty";
  const agent = inAppBrowser || pageFetch ? undefined : token;
  const preference = acceptPreference(signals.accept);

  if (options.policy === "accept-only") {
    return {
      format: preference === "markdown" ? "markdown" : "html",
      reason: preference === "none" ? "default" : "accept",
      agent,
      vary: "Accept",
    };
  }

  const vary = "Accept, User-Agent";
  if (agent) {
    return { format: "markdown", reason: "agent", agent, vary };
  }
  if (preference === "markdown") {
    return { format: "markdown", reason: "accept", agent, vary };
  }
  if (token) {
    return { format: "html", reason: inAppBrowser ? "in-app-browser" : "page-fetch", agent, vary };
  }
  return { format: "html", reason: preference === "html" ? "accept" : "default", agent, vary };
}

/**
 * Decides whether a page URL answers with HTML or Markdown, and says why.
 *
 * 1. An in-app browser (Claude desktop, Cursor, Gemini for iOS) is never an agent.
 * 2. A request with `Sec-Fetch-Dest: empty` is never an agent.
 * 3. A known AI agent gets Markdown, whatever its `Accept` header says.
 * 4. Anyone else gets Markdown when `Accept` ranks it at or above HTML.
 *
 * Takes a `Request`, a `Headers`, or the three header values.
 */
export function decideFormat(
  request: RequestLike | HeadersLike | RequestSignals,
  options: Options = {},
): Decision {
  const decision = negotiate(readSignals(request), options);
  const forced = options.override?.(decision);
  if (forced === undefined || forced === decision.format) {
    return decision;
  }
  return { ...decision, format: forced, reason: "override" };
}

/**
 * Headers to add to a Markdown response: `Vary`, so a shared cache never gives
 * the Markdown copy of a URL to a browser. Add your own `Content-Type`.
 */
export function markdownHeaders(decision: Decision): { Vary: string } {
  return { Vary: decision.vary };
}
