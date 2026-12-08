#!/usr/bin/env node
// Repository rules that a type check or a test inside the runtimes can't see.
//
//   node scripts/check-repo.mjs            the package, its tests and the README
//   node scripts/check-repo.mjs <base>     also the files changed since <base>

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const problems = [];

// The package runs in Next.js middleware, Vercel's Edge Runtime and Cloudflare
// Workers, and sites install it into all three.
const pkg = JSON.parse(read("package.json"));
for (const field of ["dependencies", "peerDependencies", "optionalDependencies"]) {
  if (Object.keys(pkg[field] ?? {}).length > 0) {
    problems.push(`package.json: "${field}" must stay empty; the package ships with no runtime dependencies`);
  }
}

const tokensIn = (source) => [...source.matchAll(/token: "([^"]+)"/g)].map((match) => match[1]);
const agents = tokensIn(read("src/agents.ts"));

// The README is the spec sites read; it must match the code.
const readme = read("README.md");
const count = /holds (\d+) agents/.exec(readme)?.[1];
if (Number(count) !== agents.length) {
  problems.push(`README.md: says the list holds ${count} agents; src/agents.ts has ${agents.length}`);
}
const exported = [...read("src/index.ts").matchAll(/^export \{([^}]+)\}/gm)].flatMap((match) =>
  match[1].split(",").map((name) => name.trim()),
);
for (const name of exported) {
  if (!new RegExp(`\\b${name}\\b`).test(readme)) {
    problems.push(`README.md: the export ${name} is not documented`);
  }
}
for (const block of readme.matchAll(/```ts\n([\s\S]*?)```/g)) {
  const imported = /import \{([^}]+)\} from "@sentry\/agent-markdown"/.exec(block[1]);
  for (const name of imported?.[1].split(",").map((part) => part.trim()) ?? []) {
    if (!exported.includes(name)) {
      problems.push(`README.md: an example imports ${name}, which the package does not export`);
    }
  }
}

const base = process.argv[2];
if (base) {

  // Craft writes the changelog from PR titles at release.
  if (git("diff", "--name-only", `${base}...HEAD`).split("\n").includes("CHANGELOG.md")) {
    problems.push("CHANGELOG.md: changed by hand. Craft writes it at release from PR titles; revert the change.");
  }

  // A new agent is matched against a request its client really sent.
  const before = new Set(tokensIn(git("show", `${base}:src/agents.ts`)));
  const table = read("test/decide.test.ts").toLowerCase();
  for (const token of agents.filter((agent) => !before.has(agent))) {
    if (!table.includes(token.toLowerCase())) {
      problems.push(
        `test/decide.test.ts: no request names the new agent "${token}". Add a row with the User-Agent and Accept its client sent.`,
      );
    }
  }
}

if (problems.length > 0) {
  console.error(problems.map((problem) => `check-repo: ${problem}`).join("\n"));
  process.exit(1);
}
console.log(`check-repo: ${agents.length} agents, ${exported.length} exports documented`);
