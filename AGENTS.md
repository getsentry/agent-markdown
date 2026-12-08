# Agent Instructions

`@sentry/agent-markdown` decides whether a page URL answers with HTML or Markdown, and builds and sends each visit's report to Profound. It holds one rule and one list of AI agent user agents, shared by docs.sentry.io, sentry.io, sentry.io/changelog, mcp.sentry.dev and cli.sentry.dev. The README states the rule.

## Commands

| Task | Command |
|------|---------|
| Install | `pnpm install` |
| All checks | `pnpm check` |
| Test (all, in Node, Vercel's Edge Runtime and workerd) | `pnpm test` |
| Test (one runtime) | `pnpm vitest run --project workerd` |
| Test (single) | `pnpm vitest run --project node -t "ChatGPT-User"` |
| Lint | `pnpm lint` |
| Type check | `pnpm typecheck` |
| Build | `pnpm build` |
| Check the tarball | `pnpm build && pnpm pack && node scripts/verify-pack.mjs` |

## Layout

| File | Holds |
|------|-------|
| `src/agents.ts` | The agent list, the in-app browser list, `detectAgent` |
| `src/accept.ts` | `acceptPreference`, the `Accept` header reader |
| `src/decide.ts` | `decideFormat`, the options, `markdownHeaders` |
| `src/report.ts` | `isPageRequest`, `profoundEntry`, `sendToProfound` |
| `test/decide.test.ts` | One table of real requests, and one test per option |
| `test/report.test.ts` | Which requests are page views, the entry for a proxied and a direct visit, failures |

## Conventions

- **No runtime dependencies and no Node APIs in `src/`.** The package runs in Next.js middleware, Vercel's Edge Runtime and Cloudflare Workers, and `vitest.config.ts` runs the same tests in all three. `src/` touches only strings and the standard `Request` and `Headers`, through the structural types in `src/decide.ts`, plus the global `fetch` and `console` in `src/report.ts`, reached through `globalThis`. `tsconfig.json` loads no Node or DOM types, so `pnpm typecheck` fails on `process` or `Buffer`. Keep it that way.
- **Imports end in `.js`** (`./agents.js`). The package is ESM built by `tsc`.
- **A new agent needs a real request.** Add its entry to `DEFAULT_AGENTS` with `provider` and `kind`, and add a row to the table in `test/decide.test.ts` with the exact `User-Agent` and `Accept` the client sent. Say in the PR where you saw it.
- **A new option needs a Sentry site that needs it.** Name the site in the option's doc comment and in the README.
- **Tests cover real requests, not rare cases.** A test earns its place only if it would catch a break that a site's visitors would see.
- **Update the README in the same PR** when the rule, the lists or the options change.
- **Leave `CHANGELOG.md` alone.** Craft writes it from PR titles at release.
- Commit and PR title format: `type(scope): Subject`, for example `feat(agents): Add DuckAssistBot`. Types: `feat`, `fix`, `ref`, `perf`, `style`, `docs`, `test`, `ci`, `build`, `chore`, `meta`, `license`. CI checks it.

## References

- Commit format: https://develop.sentry.dev/sdk/getting-started/standards/code-submission/#commit-message-format
- Releases: [RELEASING.md](RELEASING.md)
