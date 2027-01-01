// The error table on /sandbox/errors, from ERROR_CATALOG in the published TypeScript SDK. The Python SDK, the CLI and
// the API are built from the same catalog, but not published on the same day: a code only the Python package has is
// added and marked. Its catalog has no meanings, so data/error-help.json holds them.
//
// Each code gets one row and one lower-case anchor: the SDKs and the CLI print a link that ends in #<code>.
// data/error-help.json holds text written by hand; it replaces the catalog's `meaning` or `fix` for that code.
import { STATUS_CODES } from 'node:http';
import { readFileSync } from 'node:fs';
import { cell, readPage, writeRegion } from './published.mjs';

export const PACKAGE = '@tangle-network/sandbox';
const PYPI = 'pypi:tangle-sandbox';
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

export function readPythonCatalog(files) {
  const body = /^ERROR_CATALOG\b[^=]*= \{\n([\s\S]*?)\n\}/m.exec(files.get('tangle_sandbox/_error_catalog.py') ?? '')?.[1];
  if (!body) throw new Error('reference-errors: the Python package has no ERROR_CATALOG; update scripts/reference-errors.mjs');
  return body.split('\n').map((line) => {
    const m = /^\s*"(\w+)": \((\d{3}), (True|False), (["'])(.*)\4\),?$/.exec(line);
    if (!m) throw new Error(`reference-errors: cannot read this line of the Python catalog: ${line.trim().slice(0, 160)}`);
    return { code: m[1], status: Number(m[2]), retry: m[3] === 'True', meaning: '', fix: m[5].replace(/\\(.)/g, '$1'), pythonOnly: true };
  });
}

export function render(codes, version) {
  const python = codes.filter((c) => c.pythonOnly).length;
  const out = [`${codes.length} codes: ${codes.length - python} as published in \`${PACKAGE}\` version ${version}${python ? `, and ${python} that only the \`tangle-sandbox\` Python package lists so far, marked **Python only**` : ''}.`];
  for (const status of [...new Set(codes.map((c) => c.status))].sort((a, b) => a - b)) {
    out.push('', `### ${status} ${STATUS_CODES[status]}`, '', '| Code | Retry | Meaning | What to do |', '|---|---|---|---|');
    const rows = codes.filter((c) => c.status === status).sort((a, b) => (a.code.toLowerCase() < b.code.toLowerCase() ? -1 : 1));
    for (const c of rows) {
      const text = { ...c, ...help[c.code] };
      out.push(`| <span id="${c.code.toLowerCase()}" />\`${c.code}\` | ${c.retry ? 'Yes' : 'No'} | ${c.pythonOnly ? '**Python only.** ' : ''}${cell(text.meaning)} | ${cell(text.fix)} |`);
    }
  }
  return out.join('\n');
}

export function notes(codes) {
  const known = new Set(codes.map((c) => c.code));
  const found = codes.filter((c) => !c.meaning && !help[c.code]?.meaning).map((c) => `data/error-help.json: ${c.code} has no meaning in the package; write one here`);
  found.push(...Object.keys(help).filter((code) => !known.has(code)).map((code) => `data/error-help.json: ${code} is not in the catalog; delete its entry`));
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
  packages: [PACKAGE, PYPI],
  read: ([npm, pypi]) => {
    const codes = readCatalog(npm.files);
    const known = new Set(codes.map((c) => c.code));
    return [...codes, ...readPythonCatalog(pypi.files).filter((c) => !known.has(c.code))];
  },
  write: (codes, version) => (writeRegion(PAGE, 'error-codes', render(codes, version)) ? [PAGE] : []),
  problems: () => [],
  notes,
};
