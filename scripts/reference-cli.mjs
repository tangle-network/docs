// The command reference under /sandbox/cli, from the command tree of the published CLI.
//
// Every command has a "### `tangle ...`" section. The part between the generated:cli markers holds its description,
// usage line and options and is written here; the example, the request and the notes below it are written by hand.
// A new command gets a section after its nearest relative. A command that is gone loses its section, unless someone
// wrote text there: then the build fails and names the line.
// data/cli-help.json holds descriptions written by hand; one replaces the CLI's own text for that command.
import { readFileSync } from 'node:fs';
import { allPages, cell, readPage, writePage, writeRegion } from './published.mjs';
import { commandTree } from './cli-tree.mjs';

const PACKAGE = '@tangle-network/sandbox-cli';
// Which page documents which commands. A command group that is on no list goes to the last page.
const PAGES = [
  ['sandbox/cli/sandboxes', 'Sandbox commands', ['sandbox', 'use', 'exec', 'loop', 'lane', 'ssh', 'ssh-proxy', 'ssh-keys', 'snapshot', 'branch', 'usage']],
  ['sandbox/cli/workspace', 'File, git, process and preview commands', ['fs', 'search', 'git', 'process', 'preview', 'run']],
  ['sandbox/cli/agents', 'Agent, fleet, batch and graph commands', ['agent', 'ask', 'backend', 'batch', 'fleet', 'mcp', 'supervise', 'graph', 'skill']],
  ['sandbox/cli/workflows', 'Workflow commands', ['workflows']],
  ['sandbox/cli/hub-and-lines', 'Hub and line commands', ['hub', 'lines', 'context']],
  ['sandbox/cli/intelligence', 'Intelligence and trace commands', ['intelligence', 'traces', 'connect', 'opencode-exporter']],
  ['sandbox/cli/account', 'Account, key, secret, team and template commands', ['login', 'signup', 'auth', 'keys', 'secret', 'team', 'template', 'environments', 'explore', 'update']],
];
// Still in the published CLI, but the product is retired: no entry, and no page may show it.
const RETIRED = ['tangle solve'];
const help = JSON.parse(readFileSync(new URL('../data/cli-help.json', import.meta.url), 'utf8'));
const OPEN = '{/* generated:cli */}';
const CLOSE = '{/* /generated:cli */}';

const top = (c) => c.path.split(' ')[1];
const slug = (path) => path.replace(/ /g, '-');
const pageOf = (c) => (PAGES.find(([, , groups]) => groups.includes(top(c))) ?? PAGES.at(-1))[0];
const sentence = (s) => (!s || /[.!?:]$/.test(s) ? s : `${s}.`);

function optionRow(o) {
  const empty = o.default === undefined || o.default === null || o.default === false || o.default === '' || (Array.isArray(o.default) && !o.default.length);
  const text = [o.required ? 'Required.' : '', o.description && cell(o.description), o.choices.length ? `Choices: ${o.choices.map((c) => `\`${c}\``).join(', ')}.` : ''].filter(Boolean);
  if (text.length > 1 && o.description && o.choices.length) text[text.length - 2] = sentence(text.at(-2));
  return `| \`${o.flags.replace(/\|/g, '\\|')}\` | ${empty ? '' : `\`${[o.default].flat().join(' ').replace(/\|/g, '\\|')}\``} | ${text.join(' ')} |`;
}

export function renderCommand(c) {
  const out = [OPEN, '', sentence(cell(c.description ?? ''))];
  if (c.aliases.length) out.push('', `Also: ${c.aliases.map((a) => `\`${a}\``).join(', ')}.`);
  out.push('', '{/* sandbox-proof: skip Usage line, not a program */}', '', '```bash', [c.path, ...c.args, ...(c.options.length ? ['[options]'] : [])].join(' '), '```');
  if (c.options.length) out.push('', '| Option | Default | Description |', '|---|---|---|', ...c.options.map(optionRow));
  return [...out, '', CLOSE];
}

// Headings outside code fences: { line, level, text }.
function headings(lines) {
  const out = [];
  let fence = null;
  lines.forEach((l, line) => {
    const f = /^\s*(`{3,}|~{3,})/.exec(l)?.[1];
    if (f) fence = fence === null ? f : l.trim().startsWith(fence) ? null : fence;
    const h = !fence && /^(#{1,6}) (.+?)\s*$/.exec(l);
    if (h) out.push({ line, level: h[1].length, text: h[2] });
  });
  return out;
}
function sections(lines) {
  const all = headings(lines);
  return all.flatMap((h, i) => {
    const path = h.level === 3 && /^`(tangle [^`]+)`$/.exec(h.text)?.[1];
    return path ? [{ path, start: h.line, end: all[i + 1]?.line ?? lines.length }] : [];
  });
}
const handText = (lines, { start, end }) => {
  const body = lines.slice(start + 1, end);
  const a = body.indexOf(OPEN), b = body.indexOf(CLOSE);
  return (a < 0 ? body : [...body.slice(0, a), ...body.slice(b + 1)]).join('\n').trim();
};

function writeCommands(page, commands) {
  let lines = readPage(page).split('\n');
  const names = new Set(commands.map((c) => c.path));
  for (const s of sections(lines).reverse()) if (!names.has(s.path) && !handText(lines, s)) lines.splice(s.start, s.end - s.start);
  for (const c of commands) {
    const have = sections(lines);
    let s = have.find((x) => x.path === c.path);
    if (!s) {
      const shared = (x) => { const a = x.path.split(' '), b = c.path.split(' '); let n = 0; while (n < a.length && a[n] === b[n]) n += 1; return n; };
      const best = Math.max(0, ...have.map(shared));
      const after = have.filter((x) => shared(x) === best).at(-1);
      const next = headings(lines).find((h) => h.level === 2 && /^Next\b/.test(h.text));
      const at = after?.end ?? next?.line ?? lines.length;
      lines.splice(at, 0, `### \`${c.path}\``, '', OPEN, CLOSE, '');
      s = { start: at, end: at + 5 };
    }
    let open = lines.indexOf(OPEN, s.start), close = lines.indexOf(CLOSE, s.start);
    if (open < 0 || open >= s.end) { lines.splice(s.start + 1, 0, '', OPEN, CLOSE); open = s.start + 2; close = open + 1; }
    lines.splice(open, close - open + 1, ...renderCommand(c));
  }
  return writePage(page, lines.join('\n'));
}

function write(commands, version) {
  const changed = new Set();
  const mark = (page, did) => { if (did) changed.add(page); };
  const shown = commands.filter((c) => c.runs);
  for (const [name] of PAGES) {
    const page = `${name}.mdx`;
    const own = shown.filter((c) => pageOf(c) === name);
    mark(page, writeCommands(page, own));
    const byPath = new Map(own.map((c) => [c.path, c]));
    const order = sections(readPage(page).split('\n')).map((s) => byPath.get(s.path)).filter(Boolean);
    mark(page, writeRegion(page, 'cli-index', ['| Command | What it does |', '|---|---|', ...order.map((c) => `| [\`${c.path}\`](#${slug(c.path)}) | ${cell(c.description)} |`)].join('\n')));
  }
  const rows = PAGES.map(([name, title]) => `| [${title}](/${name}) | ${[...new Set(shown.filter((c) => pageOf(c) === name).map(top))].map((g) => `\`${g}\``).join(', ')} |`);
  mark('sandbox/cli.mdx', writeRegion('sandbox/cli.mdx', 'cli-pages', [`${shown.length} commands, as published in \`${PACKAGE}\` version ${version}.`, '', '| Page | Commands |', '|---|---|', ...rows].join('\n')));
  return [...changed];
}

// ---------- the check: every tangle command line on every page ----------
const flagNames = (flags) => flags.split(/[\s,|]+/).filter((x) => x.startsWith('-')).map((x) => x.replace(/[=<[].*$/, ''));
const shellWords = (s) => [...s.matchAll(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|\\.|[^\s"'])+/g)].map((m) => m[0]);
const BEFORE = new Set(['npx', '-y', '--yes', 'sudo', 'time', '$', 'exec', '!', 'if', 'then', 'do']);

const oneOf = (names) => (names.length ? `one of ${[...new Set(names)].sort().join(', ')}` : 'it without options');

function checkLine(line, tree) {
  const w = shellWords(line);
  const at = w.findIndex((x) => x === 'tangle' || /^@tangle-network\/sandbox-cli(@|$)/.test(x));
  if (at < 0 || w.slice(0, at).some((x) => !/^[A-Z_][A-Z0-9_]*=/.test(x) && !BEFORE.has(x))) return null;
  let command = tree.get('tangle');
  let i = at + 1;
  const flag = (x) => {
    const name = x.replace(/=.*$/, '').replace(/[;)`,.]+$/, '');
    if (['--help', '-h', '--version', '-V'].includes(name)) return { known: true };
    const spec = command.accepted.find((f) => flagNames(f).some((n) => n === name || n === name.replace(/^--no-/, '--') || (/^-[a-z]/i.test(name) && n.length === 2 && name.startsWith(n))));
    return { known: Boolean(spec), name, takesValue: Boolean(spec) && /[<[]/.test(spec) && !x.includes('=') && !(name.length > 2 && name[1] !== '-') };
  };
  for (; i < w.length; i += 1) {
    if (/^--?[a-z]/i.test(w[i])) { const f = flag(w[i]); if (!f.known) break; if (f.takesValue) i += 1; continue; }
    const next = tree.get(`${command.path} ${w[i]}`);
    if (!next) break;
    command = next;
  }
  if (RETIRED.some((r) => `${command.path} ${w[i] ?? ''} `.startsWith(`${r} `))) return `\`${command.path} ${w[i] ?? ''}\` belongs to a retired product; delete the line and what the text says about it`;
  if (command.group && !command.runs && w[i] && /^[a-z][\w-]*$/.test(w[i])) return `\`${command.path} ${w[i]}\` is not a command; use ${oneOf([...tree.keys()].filter((p) => p.startsWith(`${command.path} `) && p.split(' ').length === command.path.split(' ').length + 1).map((p) => p.split(' ').at(-1)))}, or delete the line`;
  if (command.anyOption) return null;
  for (; i < w.length; i += 1) {
    const x = w[i];
    if (x === '--' || x.startsWith('#') || /^(\|\|?|&&?|;|[0-9]?[<>].*)$/.test(x)) break;
    if (!/^--?[a-z]/i.test(x)) continue;
    const f = flag(x);
    if (!f.known) return `\`${command.path}\` has no option \`${f.name}\`; use ${oneOf(command.accepted.flatMap(flagNames).filter((n) => n.startsWith('--')))}, or remove it`;
    if (f.takesValue) i += 1;
    if (/;$/.test(x)) break;
  }
  return null;
}

function problems(commands) {
  const tree = new Map(commands.flatMap((c) => [c.path, ...c.aliases].map((p) => [p, c])));
  const found = [];
  for (const { page, lines } of allPages()) {
    if (page.startsWith('release-notes/')) continue; // a dated note keeps the names of its day
    const check = (text, line) => { const p = checkLine(text, tree); if (p) found.push(`pages/${page}:${line}: ${p}`); };
    let fence = null, shell = false, joined = '', from = 0;
    lines.forEach((l, i) => {
      const f = /^\s*(`{3,}|~{3,})\s*([\w-]*)/.exec(l);
      if (f && fence === null) { fence = f[1]; shell = /^(bash|sh|shell|zsh|console)$/.test(f[2]); return; }
      if (f && l.trim().startsWith(fence)) { fence = null; return; }
      if (fence === null) {
        for (const m of l.matchAll(/`([^`]+)`/g)) if (/^(npx (-y )?)?(tangle|@tangle-network\/sandbox-cli)\s+[a-z-]/.test(m[1])) check(m[1].replace(/\\\|/g, '|'), i + 1);
        return;
      }
      if (!shell) return;
      if (!joined) from = i + 1;
      joined += l.replace(/\\$/, ' ');
      if (l.endsWith('\\')) return;
      for (const part of joined.split(/\s(?:&&|\|\||;|\|)\s|\$\(/)) check(part.replace(/^\s*\$\s+/, '').replace(/\)["']?\s*$/, ''), from);
      joined = '';
    });
    for (const s of sections(lines)) if (!tree.has(s.path) || RETIRED.some((r) => s.path.startsWith(r))) found.push(`pages/${page}:${s.start + 1}: \`${s.path}\` is not a command; move what is still true and delete the section`);
  }
  return [...new Set(found)];
}

function notes(commands) {
  const paths = new Set(commands.map((c) => c.path));
  return [
    ...commands.filter((c) => c.runs && !c.description).map((c) => `data/cli-help.json: \`${c.path}\` has no description in the CLI; write one here`),
    ...Object.keys(help).filter((path) => !paths.has(path)).map((path) => `data/cli-help.json: \`${path}\` is not a command; delete its entry`),
  ];
}

export const reference = {
  name: 'CLI commands',
  packages: [PACKAGE, '@tangle-network/sandbox', '@tangle-network/agent-interface'], // the CLI takes some choices from the other two
  read: (packages) => commandTree(packages).map((c) => ({ ...c, description: help[c.path] ?? c.description })),
  write: (commands, version) => write(commands.filter((c) => !RETIRED.some((r) => `${c.path} `.startsWith(`${r} `))), version),
  problems,
  notes,
};
