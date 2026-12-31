// The error table on /sandbox/errors, from ERROR_CATALOG in the published TypeScript SDK. The Python SDK, the CLI and
// the API are built from the same catalog.
//
// Each code gets one row and one lower-case anchor: the SDKs and the CLI print a link that ends in #<code>.
// data/error-help.json holds text written by hand; it replaces the catalog's `meaning` or `fix` for that code.
import { STATUS_CODES } from 'node:http';
import { readFileSync } from 'node:fs';
import { cell, readPage } from './published.mjs';

export const PACKAGE = '@tangle-network/sandbox';
const PAGE = 'sandbox/errors.mdx';
const help = JSON.parse(readFileSync(new URL('../data/error-help.json', import.meta.url), 'utf8'));

export function readCatalog(files) {
  for (const [path, src] of files) {
    if (!/^dist\/.*\.js$/.test(path)) continue;
    const body = /\bconst ERROR_CATALOG = \{\n([\s\S]*?)\n\};/.exec(src)?.[1];
    if (!body) continue;
    const codes = body.split('\n').map((line) => {
      const m = /^\s*(\w+): (["'`])(\d{3}) (retry|final) \| (.*?) \| (.*)\2,?$/.exec(line);
      if (!m) throw new Error(`reference-errors: cannot read this catalog line in ${path}: ${line.trim().slice(0, 160)}`);
      const text = (s) => s.replace(/\\(.)/g, '$1');
      return { code: m[1], status: Number(m[3]), retry: m[4] === 'retry', meaning: text(m[5]), fix: text(m[6]) };
    });
    return codes;
  }
  throw new Error('reference-errors: the SDK bundle has no ERROR_CATALOG; update scripts/reference-errors.mjs');
}

// The docs say "coding agent", "sandbox" and "Tangle" where the catalog says "harness", "box" and "the operator".
const SITE_WORDS = [
  [/\bharness\b/g, 'coding agent'],
  [/(?<![-.])\bbox\b(?![.-])/g, 'sandbox'],
  [/\b([Aa])sk the operator\b/g, '$1sk support'],
  [/\b(?:the|an) operator\b/g, 'Tangle'],
  [/\bThe operator\b/g, 'Tangle'],
  [/\b(this|the|The) deployment\b/g, '$1 service'],
];
const siteWords = (s) => SITE_WORDS.reduce((text, [from, to]) => text.replace(from, to), s);

export function render(codes, version) {
  const out = [`${codes.length} codes, as published in \`${PACKAGE}\` version ${version}.`];
  for (const status of [...new Set(codes.map((c) => c.status))].sort((a, b) => a - b)) {
    out.push('', `### ${status} ${STATUS_CODES[status]}`, '', '| Code | Retry | Meaning | What to do |', '|---|---|---|---|');
    const rows = codes.filter((c) => c.status === status).sort((a, b) => (a.code.toLowerCase() < b.code.toLowerCase() ? -1 : 1));
    for (const c of rows) {
      const text = { meaning: siteWords(c.meaning), fix: siteWords(c.fix), ...help[c.code] };
      out.push(`| <span id="${c.code.toLowerCase()}" />\`${c.code}\` | ${c.retry ? 'Yes' : 'No'} | ${cell(text.meaning)} | ${cell(text.fix)} |`);
    }
  }
  return out.join('\n');
}

export function problems(codes) {
  const known = new Set(codes.map((c) => c.code));
  const found = Object.keys(help).filter((code) => !known.has(code)).map((code) => `data/error-help.json: ${code} is not in the catalog; delete its entry`);
  let generated = false;
  readPage(PAGE).split('\n').forEach((line, i) => {
    if (line.includes('generated:error-codes')) generated = !line.includes('/generated:');
    const code = !generated && /^\| \d{3} \| <span id="[^"]*" \/>`(\w+)`/.exec(line)?.[1];
    if (known.has(code)) found.push(`pages/${PAGE}:${i + 1}: ${code} is in the catalog now, so the page lists it twice; delete this row`);
  });
  return found;
}

export const reference = {
  name: 'error codes',
  package: PACKAGE,
  read: ({ files }) => readCatalog(files),
  regions: (codes, version) => [{ page: PAGE, region: 'error-codes', body: render(codes, version) }],
  problems,
};
