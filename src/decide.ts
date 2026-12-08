import { acceptPreference } from "./accept.js";
import { type Agent, type AgentLists, isInAppBrowser, matchAgentToken } from "./agents.js";

export type Format = "markdown" | "html";

/** Why a request got its format. Log it next to the format. */
export type Reason =
  /** Markdown: the user agent is a known AI agent, and `Accept` names neither format. */
  | "agent"
  /** Either format: the `Accept` header ranked one above the other. */
  | "accept"
  /** HTML: the user agent is a known browser agent, which reads the page like a person, and `Accept` names neither format. */
  | "browser-agent"
  /** HTML: the user agent holds an agent token, but it is an in-app browser. */
  | "in-app-browser"
  /** HTML: the user agent holds an agent token, but the request is a page's own `fetch()`. */
  | "page-fetch"
  /** HTML: not an agent, and `Accept` names neither format. */
  | "default";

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
   * - `accept-first` (default): an `Accept` header that ranks one format above
   *   the other decides, for agents too. A known agent that is not a browser
   *   agent gets Markdown when its `Accept` names neither format.
   * - `accept-only`: only `Accept` picks the format, and the user agent is
   *   ignored. For mcp.sentry.dev and cli.sentry.dev, which serve Markdown only
   *   to clients that ask for `text/markdown`.
   */
  readonly policy?: "accept-first" | "accept-only";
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
  if (preference !== "none") {
    return { format: preference, reason: "accept", agent, vary };
  }
  if (agent && agent.kind !== "browser-agent") {
    return { format: "markdown", reason: "agent", agent, vary };
  }
  if (agent) {
    return { format: "html", reason: "browser-agent", agent, vary };
  }
  if (token) {
    return { format: "html", reason: inAppBrowser ? "in-app-browser" : "page-fetch", agent, vary };
  }
  return { format: "html", reason: "default", agent, vary };
}

/**
 * Decides whether a page URL answers with HTML or Markdown, and says why.
 *
 * 1. An in-app browser (Claude desktop, Cursor, Gemini for iOS) is never an agent.
 * 2. A request with `Sec-Fetch-Dest: empty` is never an agent.
 * 3. An `Accept` header that ranks one format above the other decides, for
 *    known agents too. A tie goes to Markdown.
 * 4. A known AI agent whose `Accept` names neither format gets Markdown, unless
 *    it is a browser agent.
 *
 * Takes a `Request`, a `Headers`, or the three header values.
 */
export function decideFormat(
  request: RequestLike | HeadersLike | RequestSignals,
  options: Options = {},
): Decision {
  return negotiate(readSignals(request), options);
}

/**
 * Headers to add to a Markdown response: `Vary`, so a shared cache never gives
 * the Markdown copy of a URL to a browser. Add your own `Content-Type`.
 */
export function markdownHeaders(decision: Decision): { Vary: string } {
  return { Vary: decision.vary };
}
