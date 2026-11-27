# Releasing

`@sentry/agent-markdown` is published to npm by [Craft](https://craft.sentry.dev) through
[getsentry/publish](https://github.com/getsentry/publish).

## Cutting a release

1. Open the [Release workflow](https://github.com/getsentry/agent-markdown/actions/workflows/release.yml)
   and run it. Leave the version on `auto` to let Craft pick it from the PR titles since the
   last release, or enter `patch`, `minor`, `major` or an exact version.
2. Craft bumps `package.json`, writes `CHANGELOG.md` and pushes a `release/<version>` branch.
   CI builds that branch and uploads the tarball as the `npm-package` artifact.
3. Craft opens an issue in [getsentry/publish](https://github.com/getsentry/publish/issues).
   A release approver adds the `accepted` label. Craft then publishes the tarball to npm,
   creates the GitHub release and merges the release branch into `main`.

## Rolling back

A published version can't be replaced. Fix forward:

1. Revert the bad change on `main` and cut a patch release.
2. Mark the bad version so installs warn:
   `npm deprecate @sentry/agent-markdown@<bad-version> "Use <fixed-version>"`

The five Sentry sites pin the version they install, so a bad release reaches a site only
when that site upgrades. Rolling back a site means reverting its upgrade PR.

## Who can release

Anyone with write access can run the Release workflow. Publishing needs the `accepted` label
from an approver in getsentry/publish.

Eli Lennox (`@elijames-sentry`) and Sergiy Dybskiy (`@sergical`) publish releases and
deprecate bad ones. If neither is available, ask `@getsentry/devex-eng`, the code owners,
or ask in `#discuss-dev-infra`.
