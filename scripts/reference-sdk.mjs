// The complete member lists of the TypeScript and Python SDKs, from the type declarations and docstrings the packages
// publish. The other SDK pages explain and show the members people use most; they are written by hand.
//
// data/sdk-help.json describes the members the packages say nothing about, or say in words a reader can't use, by `Class.member` in the TypeScript spelling.
// A member with null there is left out of the lists.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, allPages, cell, writeRegion } from './published.mjs';
import { pythonDeclarations } from './py-declarations.mjs';
import { declarations, firstParagraph } from './ts-declarations.mjs';

const NPM = '@tangle-network/sandbox';
const PYPI = 'pypi:tangle-sandbox';
const help = JSON.parse(readFileSync(join(ROOT, 'data/sdk-help.json'), 'utf8'));
const LANGUAGES = {
  ts: { page: 'sandbox/sdk-typescript/members.mdx', region: 'typescript-members' },
  py: { page: 'sandbox/sdk-python/members.mdx', region: 'python-members' },
};

const camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const isPublic = (m) => !m.name.startsWith('_') && !m.doc.tags?.has('internal');

// Every class a reader reaches from `client` or `box`: a manager such as `client.secrets`, or what a call returns.
// Each is { type, from, managed, members }, managers first.
function reachable(types) {
  const queue = [{ type: 'Sandbox', from: 'client', managed: true }, { type: 'SandboxInstance', from: 'box', managed: true }];
  const seen = new Map();
  while (queue.length) {
    const entry = queue.shift();
    if (seen.has(entry.type)) continue;
    const members = types.members(entry.type).filter((m) => isPublic(m) && help[`${entry.type.replace(/^Async/, '')}.${camel(m.name)}`] !== null);
    seen.set(entry.type, { ...entry, members });
    for (const m of members) {
      for (const [type] of m.type.matchAll(/\b[A-Z]\w+/g)) {
        if (!types.has(type) || !types.members(type).some((x) => x.method && isPublic(x))) continue;
        const from = `${entry.managed ? entry.from : camelLower(entry.type)}.${m.name}${m.method ? '()' : ''}`;
        queue.push({ type, from, managed: entry.managed && !m.method });
      }
    }
  }
  return [...seen.values()].sort((a, b) => b.managed - a.managed);
}
const camelLower = (s) => s[0].toLowerCase() + s.slice(1);

// The hand-written text, else the package's own; Python's docstrings come first there. the fleet client and the fleet share theirs.
function describe(type, m, { python }) {
  const own = firstParagraph(m.doc.text.split(/\n\s*(?:Args|Returns|Raises|Example|Examples|Usage)s?:/)[0]);
  if (own && python) return own;
  const name = python ? camel(m.name) : m.name;
  const plain = type.replace(/^Async/, '');
  return help[`${plain}.${name}`] ?? (plain === 'SandboxFleet' ? help[`SandboxFleetClient.${name}`] : undefined) ?? own;
}

const signature = (m) => `${m.name}${m.method ? `(${m.params.join(', ')})` : ''}`;
const code = (s) => `\`${s.replace(/`/g, "'").replace(/\|/g, '\\|')}\``;

function render(types, version, { python }) {
  const out = [`As published in version ${version}.`];
  const entries = reachable(types);
  out.push('', '| Object | Members |', '|---|---|', ...entries.map((e) => `| [${code(title(e))}](#${slug(title(e))}) | ${e.members.length} |`));
  for (const e of entries) {
    const about = firstParagraph(types.doc(e.type).text);
    out.push('', `## ${code(title(e))}`, '', `${e.managed ? `Class ${code(e.type)}.` : `Returned by ${code(e.from)}.`}${about ? ` ${cell(about)}` : ''}`);
    out.push('', '| Member | Returns | Use |', '|---|---|---|', ...e.members.map((m) => `| ${code(signature(m))} | ${code(m.type)} | ${cell(describe(e.type, m, { python }))} |`));
  }
  return out.join('\n');
}
const title = (e) => (e.managed ? e.from : e.type);
const slug = (s) => s.toLowerCase().replace(/[^\w-]/g, '');

// ---------- the check: every `client.x` and `box.x` on the pages is a member in the language of its code block ----------
function names(types) {
  return (path) => { // ['client', 'secrets', 'create'] -> an error text, or null
    let type = path[0] === 'client' ? 'Sandbox' : 'SandboxInstance';
    for (let i = 1; i < path.length; i += 1) {
      const m = types.members(type).find((x) => x.name === path[i]);
      if (!m) return { at: path.slice(0, i).join('.'), name: path[i], known: types.members(type).filter(isPublic).map((x) => x.name) };
      const next = m.method ? null : [...m.type.matchAll(/\b[A-Z]\w+/g)].map((x) => x[0]).find((t) => types.has(t) && types.members(t).some((x) => x.method));
      if (!next) return null;
      type = next;
    }
    return null;
  };
}

function closest(name, known) {
  const flat = (s) => s.toLowerCase().replace(/_/g, '');
  const near = known.filter((k) => flat(k) === flat(name) || flat(k).startsWith(flat(name)) || flat(name).startsWith(flat(k)));
  return near.length ? `did you mean \`${near.join('`, `')}\`?` : `it has ${known.map((k) => `\`${k}\``).join(', ')}`;
}

function problems({ ts, py }) {
  const check = { ts: names(ts), py: names(py) };
  const found = [];
  const NAMED = /(?<![\w.$/-])(client|box)((?:\.[A-Za-z]\w*)+)/g;
  const paths = (text) => [...text.matchAll(NAMED)].map((m) => [m[1], ...m[2].slice(1).split('.')]);
  for (const { page, lines } of allPages()) {
    if (!page.startsWith('sandbox/')) continue;
    let block = null;
    const report = (line, wrong, language) => found.push(`pages/${page}:${line}: \`${wrong.at}\` has no member \`${wrong.name}\` in the ${language} SDK; ${closest(wrong.name, wrong.known)}`);
    const closeBlock = () => {
      const { language, from, text } = block;
      const src = text.join('\n');
      for (const root of ['client', 'box']) {
        // Another library's client, or a handle this check does not follow, is not ours to judge.
        const made = new RegExp(`\\b${root}(?:: \\w+)? = (?:await )?(?:new )?([\\w.]+)`).exec(src)?.[1];
        if (made && !(root === 'client' ? /^(Async)?Sandbox$/ : /^client\.(create|get|createIsolated|create_isolated|waitForRunning)$/).test(made)) continue;
        if (!made && !(root === 'client' ? page.includes('/sdk-') : false)) continue;
        text.forEach((l, i) => { for (const p of paths(l)) if (p[0] === root) { const wrong = check[language](p); if (wrong) report(from + i, wrong, language === 'ts' ? 'TypeScript' : 'Python'); } });
      }
    };
    lines.forEach((l, i) => {
      const f = /^\s*(`{3,}|~{3,})\s*([\w-]*)/.exec(l);
      if (f) {
        if (block) { if (block.language) closeBlock(); block = null; } else block = { language: { ts: 'ts', typescript: 'ts', js: 'ts', tsx: 'ts', python: 'py', py: 'py' }[f[2]], from: i + 2, text: [] };
        return;
      }
      if (block) { block.text.push(l); return; }
      for (const m of l.matchAll(/`([^`]+)`/g)) for (const p of paths(m[1])) {
        const wrong = check.ts(p);
        if (wrong && check.py(p)) report(i + 1, wrong, 'TypeScript or Python');
      }
    });
  }
  return [...new Set(found)];
}

function notes({ ts, py }) {
  const found = [];
  const undescribed = (types, python) => reachable(types).flatMap((e) => e.members.filter((m) => !describe(e.type, m, { python })).map((m) => `${e.type}.${python ? camel(m.name) : m.name}`));
  for (const key of new Set([...undescribed(ts, false), ...undescribed(py, true)])) found.push(`data/sdk-help.json: \`${key}\` has no description in the package; add one here`);
  for (const key of Object.keys(help)) {
    const [type, name] = key.split('.');
    if (![type, `Async${type}`].some((t) => [ts, py].some((types) => types.members(t).some((m) => camel(m.name) === name)))) found.push(`data/sdk-help.json: \`${key}\` is in neither SDK; delete its entry`);
  }
  return found;
}

export const reference = {
  name: 'SDK members',
  packages: [NPM, PYPI],
  read: ([npm, pypi]) => ({ ts: declarations(npm), py: pythonDeclarations(pypi), versions: { ts: npm.version, py: pypi.version } }),
  write: (model) => Object.entries(LANGUAGES).filter(([key, { page, region }]) => writeRegion(page, region, render(model[key], model.versions[key], { python: key === 'py' }))).map(([, { page }]) => page),
  problems,
  notes,
};
