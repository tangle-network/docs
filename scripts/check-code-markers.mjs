#!/usr/bin/env node
// Every code block under pages/sandbox needs a comment on the line before it that says whether its program is
// run against production after a release:
//
//   {/* sandbox-proof: run */}
//   {/* sandbox-proof: skip <reason> */}
//   {/* sandbox-proof: owed model <reason> */}
//
// The run after a release fails on a block without one, so this check fails the build first.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MARKER = /^\s*\{\/\* sandbox-proof: (?:run(?: [^\n]*?)?|(?:skip|owed model) [^\n]*?\S[^\n]*?) \*\/\}\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;

export function unmarked(source) {
  const lines = source.split('\n');
  const missing = [];
  for (let i = 0; i < lines.length; i += 1) {
    const fence = FENCE.exec(lines[i]);
    if (!fence) continue;
    let before = i - 1;
    while (before >= 0 && !lines[before].trim()) before -= 1;
    if (!MARKER.test(lines[before] ?? '')) missing.push(i + 1);
    const end = new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`);
    for (i += 1; i < lines.length && !end.test(lines[i]); i += 1);
  }
  return missing;
}

const root = 'pages/sandbox';
const problems = readdirSync(root, { recursive: true })
  .filter((file) => file.endsWith('.mdx'))
  .sort()
  .flatMap((file) => unmarked(readFileSync(join(root, file), 'utf8')).map((line) => `${join(root, file)}:${line}`));

for (const place of problems) console.error(`${place}: this code block has no sandbox-proof comment before it`);
if (problems.length) {
  console.error('Add {/* sandbox-proof: run */} above a program that can run as it stands, or {/* sandbox-proof: skip <reason> */}.');
  process.exit(1);
}
console.log('check-code-markers: every code block under pages/sandbox has its comment');
