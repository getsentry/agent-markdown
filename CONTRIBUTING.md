# Contributing to @sentry/agent-markdown

We welcome contributions! Before submitting a non-trivial change, please open an issue
so we can align on scope and approach. If the issue is already assigned to someone,
leave a comment asking if you can help before opening a PR.

To propose an agent for the default list, open an issue with a real `User-Agent` and
`Accept` header and say where you saw them.

## Getting Started

1. Fork the repository and clone your fork.
2. Install Node.js 20 or later and [pnpm](https://pnpm.io/installation).
3. Install dependencies: `pnpm install`

## Development Workflow

Commits and PR titles follow Sentry's
[commit message format](https://develop.sentry.dev/sdk/getting-started/standards/code-submission/#commit-message-format):
`type(scope): Subject`, for example `feat(agents): Add DuckAssistBot`. CI checks it.

Don't edit `CHANGELOG.md`. It is written from PR titles at release.

The package must keep running in Next.js middleware, Vercel's Edge Runtime and
Cloudflare Workers, so `src/` takes no runtime dependencies and uses no Node APIs.

## Testing

Run every check: `pnpm check`

Run the tests in Node, Vercel's Edge Runtime and workerd: `pnpm test`

Run a single test in one runtime: `pnpm vitest run --project node -t "ChatGPT-User"`

Lint and type check: `pnpm lint` / `pnpm typecheck`

The main test is one table of real requests in `test/decide.test.ts`. A change to the
rule or the lists adds or changes a row there, with the headers the real client sends.

## Submitting a Pull Request

Open as a **draft**, fill in the PR description, and ensure CI passes before marking ready.

## Code Review

We use the **LOGAF scale** to signal comment weight:

- `h:` (high) — must fix: bugs, security, breakage
- `m:` (medium) — should fix: design, missing tests, clarity
- `l:` (low) — optional nit: style, minor suggestions

## AI-Assisted Contributions

You are welcome to use whatever tools you prefer for making a contribution. Please include a
`Co-Authored-By` trailer per the
[AI attribution standard](https://develop.sentry.dev/sdk/getting-started/standards/code-submission/#ai-attribution).
Any changes you propose have to be reviewed and tested by you, a human, first, before you submit
a pull request with them for the Sentry team to review. If we feel like that didn't happen, we
will close the PR outright.

## Getting Help

Have a question? Open a GitHub issue, or join the [Sentry Discord](https://discord.com/invite/sentry).

## Code of Conduct

This project follows the [Sentry Code of Conduct](https://open.sentry.io/code-of-conduct/).
