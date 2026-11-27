/** What an agent does with the pages it requests. */
export type AgentKind =
  /** Collects pages to train models, such as GPTBot. */
  | "training-crawler"
  /** Builds a search index that an assistant answers from, such as OAI-SearchBot. */
  | "search-crawler"
  /** Downloads one page for a person who is waiting on the answer, such as ChatGPT-User. */
  | "user-fetcher"
  /**
   * Drives a real browser for a person and reads the page as a person does, such
   * as Google-Agent. Gets HTML by default: Markdown would break the page for it.
   */
  | "browser-agent";

export interface Agent {
  /** Matched case-insensitively anywhere in the `User-Agent` header. */
  readonly token: string;
  readonly provider: string;
  readonly kind: AgentKind;
}

/** An app that shows pages to a person in an embedded browser and names itself in the user agent. */
export interface InAppBrowser {
  readonly name: string;
  /** Matched against the whole `User-Agent` header. */
  readonly pattern: RegExp;
}

/**
 * The AI agents Sentry sites serve Markdown to.
 *
 * An entry earlier in the list wins when a user agent holds two tokens:
 * `Claude-User (claude-code/2.1.331; ...)` is reported as `Claude-User`.
 */
export const DEFAULT_AGENTS: readonly Agent[] = [
  { token: "GPTBot", provider: "OpenAI", kind: "training-crawler" },
  { token: "ChatGPT-User", provider: "OpenAI", kind: "user-fetcher" },
  { token: "Google-Extended", provider: "Google", kind: "training-crawler" },
  { token: "anthropic-ai", provider: "Anthropic", kind: "training-crawler" },
  { token: "Claude-Web", provider: "Anthropic", kind: "training-crawler" },
  { token: "ClaudeBot", provider: "Anthropic", kind: "training-crawler" },
  { token: "Bytespider", provider: "ByteDance", kind: "training-crawler" },
  { token: "CCBot", provider: "Common Crawl", kind: "training-crawler" },
  { token: "PerplexityBot", provider: "Perplexity", kind: "search-crawler" },
  { token: "cohere-ai", provider: "Cohere", kind: "user-fetcher" },
  { token: "Applebot-Extended", provider: "Apple", kind: "training-crawler" },
  { token: "Meta-ExternalAgent", provider: "Meta", kind: "training-crawler" },
  { token: "FacebookBot", provider: "Meta", kind: "training-crawler" },
  { token: "YouBot", provider: "You.com", kind: "search-crawler" },
  { token: "Diffbot", provider: "Diffbot", kind: "training-crawler" },
  { token: "AI2Bot", provider: "Allen Institute for AI", kind: "training-crawler" },
  { token: "Amazonbot", provider: "Amazon", kind: "search-crawler" },
  { token: "OAI-SearchBot", provider: "OpenAI", kind: "search-crawler" },
  { token: "Claude-User", provider: "Anthropic", kind: "user-fetcher" },
  { token: "Claude-Code", provider: "Anthropic", kind: "user-fetcher" },
  { token: "Claude-SearchBot", provider: "Anthropic", kind: "search-crawler" },
  { token: "Perplexity-User", provider: "Perplexity", kind: "user-fetcher" },
  { token: "meta-externalfetcher", provider: "Meta", kind: "user-fetcher" },
  // Almost never seen. ChatGPT's browser agent sends a plain Chrome user agent
  // and identifies itself with `Signature-Agent: "https://chatgpt.com"` and RFC
  // 9421 signatures, which this package does not read. It gets HTML either way.
  // Profound counts its visits by OpenAI's network, not by user agent.
  // https://help.openai.com/en/articles/11845367-chatgpt-agent-allowlisting
  // https://docs.tryprofound.com/agent-analytics/crawler-verification
  { token: "OAI-Operator", provider: "OpenAI", kind: "browser-agent" },
  { token: "MistralAI-User", provider: "Mistral", kind: "user-fetcher" },
  { token: "Google-NotebookLM", provider: "Google", kind: "user-fetcher" },
  { token: "DeepSeek", provider: "DeepSeek", kind: "training-crawler" },
  { token: "Gemini-Fetch", provider: "Google", kind: "user-fetcher" },
  { token: "Google-Agent", provider: "Google", kind: "browser-agent" },
  { token: "Gemini-Deep-Research", provider: "Google", kind: "user-fetcher" },
  { token: "Amazon-User", provider: "Amazon", kind: "user-fetcher" },
  { token: "DuckAssistBot", provider: "DuckDuckGo", kind: "user-fetcher" },
  { token: "Google-CloudVertexBot", provider: "Google", kind: "user-fetcher" },
  { token: "OpenClaw", provider: "OpenClaw", kind: "browser-agent" },
  { token: "Google-GeminiNotebook", provider: "Google", kind: "user-fetcher" },
];

/**
 * Apps whose embedded browser puts the app's name in the user agent. A person
 * is reading the page, so these are never agents, even when a site adds a broad
 * agent token such as `Claude` or `Cursor`.
 */
export const DEFAULT_IN_APP_BROWSERS: readonly InAppBrowser[] = [
  // "... Claude/6.28899.6 Chrome/156.0.8078.100 Safari/537.36", also with "Electron/45.3.3"
  { name: "Claude desktop", pattern: /\bClaude\/[\d.]+ Chrome\// },
  // "... Cursor/3.32.4 Chrome/150.0.7871.250 Electron/43.8.9 Safari/537.36"
  { name: "Cursor", pattern: /\bCursor\/[\d.]+ Chrome\// },
  // "... GoogleWv/1.0 (WKWebView) GeminiiOS/1.2026.4570305"
  { name: "Gemini for iOS", pattern: /\bGeminiiOS\// },
];

export interface AgentLists {
  /**
   * The agents to recognize, replacing {@link DEFAULT_AGENTS}. Spread the
   * default to add to it, filter it to remove from it, map it to change a kind.
   *
   * For docs.sentry.io, whose pattern today also matches names such as `cursor`,
   * `codex` and `copilot`, and for sentry.io, which may want a new bot it sees in
   * its logs before the default list has it.
   */
  readonly agents?: readonly Agent[];
  /**
   * The in-app browsers to recognize, replacing {@link DEFAULT_IN_APP_BROWSERS}.
   *
   * For docs.sentry.io, which adds an app when its logs show a new one matching
   * one of its broad agent tokens.
   */
  readonly inAppBrowsers?: readonly InAppBrowser[];
}

/** The agent token in the user agent, before the in-app browser rule is applied. */
export function matchAgentToken(
  userAgent: string,
  agents: readonly Agent[] = DEFAULT_AGENTS,
): Agent | undefined {
  const haystack = userAgent.toLowerCase();
  return agents.find((agent) => haystack.includes(agent.token.toLowerCase()));
}

export function isInAppBrowser(
  userAgent: string,
  inAppBrowsers: readonly InAppBrowser[] = DEFAULT_IN_APP_BROWSERS,
): boolean {
  return inAppBrowsers.some((browser) => browser.pattern.test(userAgent));
}

/**
 * The known AI agent a `User-Agent` header belongs to, or `undefined`. An in-app
 * browser is never an agent.
 *
 * This reads the user agent only. `decideFormat(request).agent` also leaves out
 * a page's own `fetch()`, so prefer it when you have the request.
 */
export function detectAgent(
  userAgent: string | null | undefined,
  lists: AgentLists = {},
): Agent | undefined {
  if (!userAgent || isInAppBrowser(userAgent, lists.inAppBrowsers)) {
    return;
  }
  return matchAgentToken(userAgent, lists.agents);
}
