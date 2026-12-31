#!/usr/bin/env node
// Writes llms.txt, llms-full.txt and a plain-text .md beside every page into the built site, from the same source
// as the HTML pages.
//
//   node scripts/build-llms.mjs <outDir>      (yarn build runs it after `next build`, with outDir dist)
//
// llms.txt    = llms/llms.txt (the hand-written index), plus an "## Optional" list of every page that index
//               does not link yet, so a new page is listed the day it ships.
// llms-full.txt = the text of every page under pages/, in llms.txt order, each starting with its Source URL.
//               It is built from the MDX source on every build, so it cannot drift from the pages.
// <page>.md    = that page's text from llms-full.txt; the home page is /index.md. _headers names the HTML page as
//               canonical, so search engines don't list the text copy.
// The build fails when a page cannot be rendered to text. scripts/check-public.mjs then checks the
// links in both files against the built site.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const ORIGIN = 'https://docs.tangle.tools';
const ROOT = new URL('..', import.meta.url).pathname;
const PAGES = join(ROOT, 'pages');

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.mdx') ? [join(dir, e.name)] : []));

function route(file) {
  const rel = relative(PAGES, file).replace(/\\/g, '/').replace(/\.mdx$/, '');
  if (rel === 'index') return '/';
  return `/${rel.replace(/\/index$/, '')}`;
}

function frontmatter(src) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  const data = {};
  if (!m) return { data, body: src };
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z]\w*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let v = kv[2].trim();
    if (/^(["']).*\1$/.test(v)) v = v.slice(1, -1).replace(/\\"/g, '"');
    data[kv[1]] = v;
  }
  return { data, body: src.slice(m[0].length) };
}

// <SandboxLimit name="X" /> renders data/sandbox-limits.json; the text file gets the same value.
const sandboxLimits = JSON.parse(readFileSync(join(ROOT, 'data', 'sandbox-limits.json'), 'utf8'));
function inlineValues(line) {
  return line
    .replace(/<SandboxLimit name="([\w$]+)" \/>/g, (_, name) => {
      const limit = sandboxLimits.values[name];
      if (!limit) throw new Error(`unknown Sandbox limit ${name}`);
      return limit.text;
    })
    .replace(/<span id="[^"]*" \/>/g, '')
    .replace(/<code>\{sandboxLimitsSource\}<\/code>/g, `\`${sandboxLimits.package}\` version ${sandboxLimits.version}`);
}

const attr = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
const absolute = (line) => line.replace(/\]\(\/(?!\/)/g, `](${ORIGIN}/`);

// MDX to plain markdown: code fences pass through untouched; imports, comments, <Head> blocks and
// component tags are removed; tab labels, image alt text and video labels are kept as text.
export function mdxToText(body) {
  const out = [];
  const tabs = [];
  let fence = null;
  let skip = null;
  let comment = false;
  for (const raw of body.split('\n')) {
    const line = raw.trimEnd();
    const t = line.trim();
    if (fence) {
      out.push(line);
      if (t.startsWith(fence) && t.replace(/[`~]/g, '') === '') fence = null;
      continue;
    }
    const open = /^(`{3,}|~{3,})/.exec(t);
    if (open) { fence = open[1]; out.push(line); continue; }
    if (comment) { if (t.includes('*/}')) comment = false; continue; }
    if (skip) { if (new RegExp(`^</${skip}>`).test(t)) skip = null; continue; }
    if (/^\{\/\*/.test(t)) { if (!t.includes('*/}')) comment = true; continue; }
    if (/^(import|export)\s/.test(t)) continue;
    if (/^<Head>/.test(t)) { skip = 'Head'; continue; }
    if (/^<Tabs\b/.test(t) && !/^<Tabs\./.test(t)) {
      tabs.push({ items: [...(/items=\{\[([^\]]*)\]\}/.exec(t)?.[1] ?? '').matchAll(/["']([^"']+)["']/g)].map((m) => m[1]), i: 0 });
      continue;
    }
    if (/^<\/Tabs>/.test(t)) { tabs.pop(); continue; }
    if (/^<Tabs\.Tab\b/.test(t)) {
      const cur = tabs.at(-1);
      const label = cur?.items[cur.i] ?? `Option ${(cur?.i ?? 0) + 1}`;
      if (cur) cur.i += 1;
      out.push('', `**${label}:**`, '');
      continue;
    }
    if (/^<\/Tabs\.Tab>/.test(t)) continue;
    const callout = /^<Callout\b[^>]*>(.*)$/.exec(t);
    if (callout) { const kind = attr(t, 'type'); out.push(`${kind === 'warning' || kind === 'error' ? 'Warning' : 'Note'}: ${callout[1].replace(/<\/Callout>$/, '')}`.trimEnd()); continue; }
    if (/^<\/Callout>/.test(t)) continue;
    if (/^<video\b/.test(t)) { const label = attr(t, 'aria-label'); if (label) out.push(`[Video: ${label}]`); skip = 'video'; continue; }
    if (/^<\/?picture>/.test(t) || /^<source\b/.test(t)) continue;
    if (/^<img\b/.test(t)) { const alt = attr(t, 'alt'); if (alt) out.push(`[Image: ${alt}]`); continue; }
    if (/^<[A-Z][\w.]*\b[^>]*\/>$/.test(t)) continue; // a self-closing component with no text, such as <LandingPage />
    out.push(absolute(inlineValues(line)));
  }
  if (fence) throw new Error('unclosed code fence');
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Lines outside code fences that still look like JSX mean a component this converter does not know.
function leftovers(text) {
  let fence = null;
  const bad = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (fence) { if (t.startsWith(fence) && t.replace(/[`~]/g, '') === '') fence = null; continue; }
    const open = /^(`{3,}|~{3,})/.exec(t);
    if (open) { fence = open[1]; continue; }
    if (/^<\/?[A-Z][\w.]*[\s>/]/.test(t) || /<SandboxLimit\b/.test(t) || /^\{\/\*/.test(t) || /^(import|export) .* from /.test(t)) bad.push(t.slice(0, 100));
  }
  return bad;
}

const linkedPaths = (md) => [...md.matchAll(/https:\/\/docs\.tangle\.tools(\/[^\s)`"'<>]*)?/g)].map((m) => (m[1] ?? '/').replace(/[#?].*$/, '').replace(/\/$/, '') || '/');

export function build() {
  const pages = walk(PAGES).map((file) => {
    const { data, body } = frontmatter(readFileSync(file, 'utf8'));
    const text = mdxToText(body);
    const title = data.title || /^#\s+(.+)$/m.exec(text)?.[1] || route(file);
    return { file: relative(ROOT, file), route: route(file), title, description: data.description ?? '', text };
  });
  const byRoute = new Map(pages.map((p) => [p.route, p]));

  const index = inlineValues(readFileSync(join(ROOT, 'llms', 'llms.txt'), 'utf8')).trimEnd();
  if (/^## Optional\b/m.test(index)) throw new Error('llms/llms.txt must not have an Optional section; the build adds it');
  const listed = new Set(linkedPaths(index).filter((p) => byRoute.has(p)));
  const rest = pages.filter((p) => !listed.has(p.route)).sort((a, b) => a.route.localeCompare(b.route));
  const optional = rest.map((p) => `- [${p.title}](${ORIGIN}${p.route === '/' ? '/' : p.route})${p.description ? `: ${p.description}` : ''}`);
  const llms = `${index}\n${optional.length ? `\n## Optional\n\n${optional.join('\n')}\n` : ''}`;

  const order = [...new Set([...linkedPaths(index).filter((p) => byRoute.has(p)), ...rest.map((p) => p.route)])];
  const commit = process.env.COMMIT_REF || process.env.GITHUB_SHA || '';
  const head = [
    '# Tangle Docs: full text',
    '',
    `> Every page of ${ORIGIN}, as plain markdown, generated from the docs source when the site was built${commit ? ` (commit ${commit.slice(0, 12)})` : ''}. The index with one line per page is ${ORIGIN}/llms.txt.`,
    '',
    `Pages: ${order.length}. Each page starts with a "Source:" line giving its URL. Code blocks are exactly as published; tabbed examples are labelled with their tab name.`,
  ].join('\n');
  const problems = [];
  const texts = {};
  const sections = order.map((r) => {
    const p = byRoute.get(r);
    const bad = leftovers(p.text);
    if (bad.length) problems.push(`${p.file}: unconverted markup: ${bad.slice(0, 3).join(' | ')}`);
    let text = p.text;
    if (!text || r === '/') text = `# ${p.title}\n\n${p.description || 'The docs home page links to each product section listed in llms.txt.'}`;
    else if (!/^#\s/m.test(text)) text = `# ${p.title}\n\n${text}`;
    const section = `Source: ${ORIGIN}${r === '/' ? '/' : r}\n\n${text}`;
    texts[r] = `${section}\n`;
    return section;
  });
  if (sections.length !== pages.length) problems.push(`llms-full.txt has ${sections.length} pages; pages/ has ${pages.length}`);
  if (problems.length) throw new Error(`llms files not built:\n- ${problems.join('\n- ')}`);
  return { llms, full: `${head}\n\n---\n\n${sections.join('\n\n---\n\n')}\n`, pages: pages.length, optional: optional.length, texts };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const outDir = process.argv[2];
  if (!outDir) { console.error('usage: build-llms.mjs <outDir>'); process.exit(2); }
  try {
    const r = build();
    writeFileSync(join(outDir, 'llms.txt'), r.llms);
    writeFileSync(join(outDir, 'llms-full.txt'), r.full);
    const headers = [];
    for (const [page, text] of Object.entries(r.texts)) {
      const name = `${page === '/' ? '/index' : page}.md`;
      const file = join(outDir, name);
      if (existsSync(join(ROOT, 'public', name))) throw new Error(`public${name} already exists; ${page} cannot have a text copy there`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
      headers.push(`${name}\n  Link: <${ORIGIN}${page}>; rel="canonical"`);
    }
    if (existsSync(join(ROOT, 'public', '_headers'))) throw new Error('public/_headers exists; merge it with the headers written here');
    writeFileSync(join(outDir, '_headers'), `${headers.join('\n')}\n`);
    console.log(`build-llms: llms.txt (${Buffer.byteLength(r.llms)} bytes, ${r.optional} pages added under Optional), llms-full.txt (${Buffer.byteLength(r.full)} bytes, ${r.pages} pages), and ${Object.keys(r.texts).length} pages as .md`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
