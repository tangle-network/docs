// What the reference scripts share: reading a published npm package without installing or running it, and
// rewriting the generated part of a page.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join, relative } from 'node:path';

export const ROOT = new URL('..', import.meta.url).pathname;

// Minimal ustar reader: yields [path, Buffer] for each regular file.
function* untar(buf) {
  for (let off = 0; off + 512 <= buf.length;) {
    const header = buf.subarray(off, off + 512);
    if (header.every((b) => b === 0)) return;
    const str = (a, b) => header.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const name = [str(345, 500), str(0, 100)].filter(Boolean).join('/');
    const type = str(156, 157);
    if (type === '0' || type === '') yield [name, buf.subarray(off + 512, off + 512 + size)];
    off += 512 + Math.ceil(size / 512) * 512;
  }
}

export const getJson = (url) => fetch(url, { signal: AbortSignal.timeout(30000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// The newest published version as { name, version, files: Map(path inside the package -> text) }, or null when npm
// cannot be reached; the caller then keeps what is committed.
export async function npmPackage(name) {
  const meta = await getJson(`https://registry.npmjs.org/${name.replace('/', '%2f')}/latest`);
  const tarball = meta && await fetch(meta.dist.tarball, { signal: AbortSignal.timeout(60000) }).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  if (!tarball) return null;
  const files = new Map([...untar(gunzipSync(Buffer.from(tarball)))].map(([path, b]) => [path.replace(/^package\//, ''), b.toString('utf8')]));
  return { name, version: meta.version, files };
}

export const readPage = (page) => readFileSync(join(ROOT, 'pages', page), 'utf8');

export function writePage(page, next) {
  if (next === readPage(page)) return false;
  writeFileSync(join(ROOT, 'pages', page), next);
  return true;
}

// Every page as { page: 'sandbox/errors.mdx', lines }.
export function allPages(dir = join(ROOT, 'pages')) {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return allPages(path);
    return e.name.endsWith('.mdx') ? [{ page: relative(join(ROOT, 'pages'), path), lines: readFileSync(path, 'utf8').split('\n') }] : [];
  });
}

// Replaces what stands between {/* generated:<region> ... */} and {/* /generated:<region> */}. Text outside the
// markers is written by hand and never touched.
export function writeRegion(page, region, body) {
  const src = readPage(page);
  const re = new RegExp(`(\\{/\\* generated:${region} [^\\n]*\\*/\\}\\n)[\\s\\S]*?(\\{/\\* /generated:${region} \\*/\\})`);
  if (!re.test(src)) throw new Error(`pages/${page} has no generated:${region} markers`);
  return writePage(page, src.replace(re, (_, open, close) => `${open}\n${body.trim()}\n\n${close}`));
}

// The docs say "coding agent", "sandbox" and "Tangle" where the packages say "harness", "box" and "the operator".
const SITE_WORDS = [
  [/(?<![-./<"'\w])\b(H|h)arness(?:(es)|)\b(?![-./:>"=]\S)/g, (_, h, es) => `${h === 'H' ? 'Coding' : 'coding'} agent${es ? 's' : ''}`],
  [/(?<![-./<"'\w])\bbox(?:(es)|)\b(?![-./:>"=]\S)/g, (_, es) => (es ? 'sandboxes' : 'sandbox')],
  [/\b([Aa])sk the operator\b/g, '$1sk support'],
  [/\b(?:[Tt]he|an) operator\b(?!')/g, 'Tangle'],
  [/\b(this|the|The) deployment\b/g, '$1 service'],
  [/\bthe cell's\b/g, "the region's"],
];

// Text from a package as one line of MDX, in a sentence or a table cell. Code spans stay as they are; elsewhere the
// site's words replace the package's, --flags become code, and characters that would break the page are escaped.
const ESCAPES = { '|': '\\|', '<': '&lt;', '{': '&#123;', '}': '&#125;', '*': '\\*' };
export const cell = (text) => text.replace(/\s+/g, ' ').trim().split(/(`[^`]*`)/).map((part, i) => {
  if (i % 2) return part.replace(/\|/g, '\\|');
  return SITE_WORDS.reduce((t, [from, to]) => t.replace(from, to), part)
    .split(/((?<![\w-])--?[a-z][\w-]*(?![\w-]))/).map((t, j) => (j % 2 ? `\`${t}\`` : t.replace(/[|<{}*]/g, (c) => ESCAPES[c]))).join('');
}).join('');
