import type { HeadersLike } from "./decide.js";

/** Profound's Custom Log Integration: https://docs.tryprofound.com/agent-analytics/custom */
export const PROFOUND_LOGS_URL = "https://artemis.api.tryprofound.com/v1/logs/custom";

/** The parts of a standard `Request` a report reads. */
export interface VisitRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: HeadersLike;
}

// Field limits from Profound's API spec.
const MAX_HOST = 255;
const MAX_PATH = 2048;
const MAX_IP = 45;
const MAX_USER_AGENT = 1024;
const MAX_REFERER = 2048;
const MAX_QUERY_KEY = 100;
const MAX_QUERY_VALUE = 1000;

// A last path segment with a dot is a file (an image, a script, robots.txt, an
// XML sitemap), not a page. Markdown pages and llms.txt are how agents read a
// site, so they count.
const READABLE_FILES = new Set(["llms.txt", "llms-full.txt"]);

// docs.sentry.io's versioned pages end in a version, such as `npm__v9.x` or
// `manual-setup__v10.7.0`. They are pages, not files.
const VERSIONED_PAGE = /__v\d+(?:\.(?:\d+|x))*$/;

function isFile(pathname: string): boolean {
  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1);
  return (
    lastSegment.includes(".") &&
    !VERSIONED_PAGE.test(lastSegment) &&
    !lastSegment.endsWith(".md") &&
    !READABLE_FILES.has(lastSegment)
  );
}

const PREFETCH_HEADERS = ["next-router-prefetch", "next-router-segment-prefetch", "x-middleware-prefetch"];

/**
 * Whether a request is a page view worth reporting: a `GET` or `HEAD` for a
 * page, a Markdown file or `llms.txt`. Files loaded along with a page,
 * prefetches and a page's own `fetch()` are not page views.
 */
export function isPageRequest(request: VisitRequest): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return false;
  }
  const { pathname } = parseUrl(request.url);
  if (isFile(pathname)) {
    return false;
  }
  // A page's own fetch(): a framework router prefetching a link or loading the
  // next page. Next.js deletes its router headers before middleware runs, so a
  // prefetch and a navigation look the same here, and a page that shows ten
  // links would count as ten visits. People's page views are Plausible's job.
  if (request.headers.get("sec-fetch-dest") === "empty") {
    return false;
  }
  const purpose = request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "";
  if (purpose.includes("prefetch")) {
    return false;
  }
  return !PREFETCH_HEADERS.some((name) => request.headers.get(name) !== null);
}

/**
 * The visitor's IP address. sentry.io's nginx proxy sets
 * `X-Sentry-Connecting-IP` to it; Vercel's own `X-Real-IP` is then the proxy's
 * address, so it is only the fallback for sites without the proxy.
 */
function clientIp(headers: HeadersLike): string {
  return (
    headers.get("x-sentry-connecting-ip") ??
    headers.get("x-real-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    ""
  );
}

/** One visit in the shape Profound's Custom Log Integration takes. */
export interface ProfoundEntry {
  readonly timestamp: string;
  readonly method: string;
  readonly host: string;
  readonly path: string;
  readonly status_code: number;
  readonly ip: string;
  readonly user_agent: string;
  readonly query_params?: Record<string, string>;
  readonly referer?: string;
}

export interface EntryOptions {
  /**
   * The host people see. Profound files a visit under its host and drops a
   * host it doesn't track, so a site behind a proxy must pass its public host:
   * sentry.io's nginx forwards with `Host: marketing-sites-web.sentry.dev`, a
   * host Profound doesn't know. Defaults to the request URL's host.
   */
  readonly host?: string;
  /**
   * The status of the response. Middleware runs before the page is found, so
   * pass 404 when your site knows the page doesn't exist. Defaults to 200.
   */
  readonly status?: number;
  /**
   * The visitor's IP. Defaults to `X-Sentry-Connecting-IP`, then `X-Real-IP`,
   * then the first `X-Forwarded-For`. sentry.io's nginx overwrites
   * `X-Sentry-Connecting-IP`, so it can be trusted there. A site with no proxy
   * in front (docs.sentry.io, blog.sentry.io) must pass the address its host
   * saw, such as `ipAddress(request)` from `@vercel/functions`, or a client
   * could set the header and choose the IP Profound records.
   */
  readonly ip?: string;
  /** The time of the visit. Defaults to now. */
  readonly now?: Date;
}

const clip = (value: string, max: number) => value.slice(0, max);

// `URL` is not in the ES library this package compiles against, so read the
// three parts a report needs directly. Every runtime hands middleware an
// absolute URL.
const URL_PARTS = /^[a-z][a-z\d+.-]*:\/\/(?:[^@/?#]*@)?(\[[^\]]*\]|[^:/?#]*)(?::\d+)?([^?#]*)(?:\?([^#]*))?/i;

interface UrlParts {
  readonly hostname: string;
  readonly pathname: string;
  readonly search: string;
}

function parseUrl(url: string): UrlParts {
  const [, hostname = "", pathname = "", search = ""] = URL_PARTS.exec(url) ?? [];
  return { hostname: hostname.toLowerCase(), pathname: pathname || "/", search };
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replaceAll("+", " "));
  } catch {
    return value;
  }
}

function queryParams(search: string): Record<string, string> | undefined {
  if (!search) {
    return undefined;
  }
  const params: Record<string, string> = {};
  for (const pair of search.split("&")) {
    if (!pair) {
      continue;
    }
    const [key = "", ...rest] = pair.split("=");
    params[clip(decode(key), MAX_QUERY_KEY)] = clip(decode(rest.join("=")), MAX_QUERY_VALUE);
  }
  return params;
}

/** Builds the Profound entry for one visit, with every field clipped to Profound's limits. */
export function profoundEntry(request: VisitRequest, options: EntryOptions = {}): ProfoundEntry {
  const url = parseUrl(request.url);
  const query = queryParams(url.search);
  const referer = request.headers.get("referer");
  return {
    timestamp: (options.now ?? new Date()).toISOString(),
    method: request.method,
    host: clip(options.host ?? url.hostname, MAX_HOST),
    path: clip(url.pathname, MAX_PATH),
    status_code: options.status ?? 200,
    ip: clip(options.ip ?? clientIp(request.headers), MAX_IP),
    user_agent: clip(request.headers.get("user-agent") ?? "", MAX_USER_AGENT),
    ...(query && { query_params: query }),
    ...(referer && { referer: clip(referer, MAX_REFERER) }),
  };
}

interface FetchResponse {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}

type Fetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<FetchResponse>;

export interface SendOptions {
  /** The site's Profound Log Ingestion Token. */
  readonly token: string;
  /** Defaults to the global `fetch`. */
  readonly fetch?: Fetch;
}

// The same event name on every site, so one search of the request logs finds failures anywhere.
function logFailure(details: Record<string, unknown>): void {
  const { console } = globalThis as unknown as { console: { error(line: string): void } };
  console.error(JSON.stringify({ event: "profound_log_failed", ...details }));
}

/**
 * Sends entries to Profound. The promise never rejects: a failure, including
 * an entry Profound rejects in its 200 response, is logged as one JSON line
 * with `event: "profound_log_failed"`. Hand the promise to your platform's
 * `waitUntil` so the visitor doesn't wait for it.
 */
export async function sendToProfound(
  entries: readonly ProfoundEntry[],
  options: SendOptions,
): Promise<void> {
  const send = options.fetch ?? (globalThis as unknown as { fetch: Fetch }).fetch;
  try {
    const response = await send(PROFOUND_LOGS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": options.token },
      body: JSON.stringify(entries),
    });
    const body = (await response.json().catch(() => null)) as { errors?: unknown[] } | null;
    if (!response.ok || body?.errors?.length) {
      logFailure({ status: response.status, errors: body?.errors });
    }
  } catch (error) {
    logFailure({ error: String(error) });
  }
}
