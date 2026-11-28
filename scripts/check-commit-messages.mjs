#!/usr/bin/env node
// Checks commit headers against Sentry's commit message format:
// https://develop.sentry.dev/sdk/getting-started/standards/code-submission/#commit-message-format
//
//   node scripts/check-commit-messages.mjs <base>..<head>
//
// With PR_TITLE set, the pull request title is checked too. Pull requests are
// squash-merged, so the title becomes the commit on main and its changelog line.

import { execFileSync } from "node:child_process";

const TYPES = [
  "feat",
  "fix",
  "ref",
  "perf",
  "style",
  "docs",
  "test",
  "ci",
  "build",
  "chore",
  "meta",
  "license",
];
const HEADER = new RegExp(`^(?:${TYPES.join("|")})(?:\\([^()]+\\))?!?: (?<subject>.+)$`);
const MAX_HEADER = 100;
const MAX_SUBJECT = 70;

function problemWith(header) {
  // Git and GitHub write these themselves.
  if (/^(?:Merge |Revert ")/.test(header)) {
    return;
  }
  const subject = HEADER.exec(header)?.groups?.subject;
  if (!subject) {
    return `must look like "type(scope): Subject", with type one of ${TYPES.join(", ")}`;
  }
  if (header.length > MAX_HEADER) {
    return `is ${header.length} characters, the limit is ${MAX_HEADER}`;
  }
  if (subject.length > MAX_SUBJECT) {
    return `has a ${subject.length}-character subject, the limit is ${MAX_SUBJECT}`;
  }
  if (/^[a-z]/.test(subject)) {
    return "must start its subject with a capital letter";
  }
  if (subject.endsWith(".")) {
    return "must not end with a period";
  }
}

const range = process.argv[2];
if (!range) {
  console.error("Usage: check-commit-messages.mjs <base>..<head>");
  process.exit(2);
}

const headers = execFileSync("git", ["log", "--format=%s", range], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean)
  .map((header) => ({ label: "Commit", header }));
if (process.env.PR_TITLE) {
  headers.push({ label: "Pull request title", header: process.env.PR_TITLE });
}

let failed = false;
for (const { label, header } of headers) {
  const problem = problemWith(header);
  if (problem) {
    failed = true;
    console.error(`${label} "${header}" ${problem}.`);
  }
}

if (failed) {
  process.exit(1);
}
console.log(`${headers.length} commit message header(s) follow the format.`);
