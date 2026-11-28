#!/usr/bin/env node
// Verifies the packed tarball the way a site will use it: installs it under
// node_modules and imports it by package name.
//
//   pnpm build && pnpm pack && node scripts/verify-pack.mjs

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tarballs = readdirSync(process.cwd()).filter((file) => /^sentry-agent-markdown-\d.*\.tgz$/.test(file));
if (tarballs.length !== 1) {
  console.error("verify-pack: expected one sentry-agent-markdown-*.tgz, found:", tarballs);
  process.exit(1);
}

const project = mkdtempSync(join(tmpdir(), "agent-markdown-pack-"));
try {
  const installed = join(project, "node_modules", "@sentry", "agent-markdown");
  mkdirSync(installed, { recursive: true });
  execFileSync("tar", ["-xzf", join(process.cwd(), tarballs[0]), "-C", installed, "--strip-components=1"]);

  writeFileSync(
    join(project, "check.mjs"),
    `import { DEFAULT_AGENTS, decideFormat, markdownHeaders } from "@sentry/agent-markdown";

const decision = decideFormat(
  new Request("https://docs.sentry.io/", {
    headers: {
      "User-Agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
  }),
);
if (decision.format !== "markdown" || markdownHeaders(decision).Vary !== "Accept, User-Agent") {
  throw new Error(\`unexpected decision: \${JSON.stringify(decision)}\`);
}
console.log(\`verify-pack: \${DEFAULT_AGENTS.length} agents, ChatGPT-User gets \${decision.format} (\${decision.reason})\`);
`,
  );
  execFileSync(process.execPath, ["check.mjs"], { cwd: project, stdio: "inherit" });

  const files = execFileSync("tar", ["-tzf", join(process.cwd(), tarballs[0])], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  const unexpected = files.filter(
    (file) => !/^package\/(?:dist\/[\w.-]+\.(?:js|d\.ts)|package\.json|README\.md|LICENSE)$/.test(file),
  );
  if (unexpected.length > 0) {
    console.error("verify-pack: unexpected files in the tarball:", unexpected);
    process.exit(1);
  }
  console.log(`verify-pack: ${tarballs[0]} holds ${files.length} files`);
} finally {
  rmSync(project, { recursive: true, force: true });
}
