// The classes a published Python package declares, read as text: nothing is installed, imported or run. It returns the
// same shape as ts-declarations.mjs, with docstrings as the doc text.

// Logical lines: a statement that spans lines through brackets or a triple-quoted string is one, comments are gone.
function* logicalLines(src) {
  let text = '', depth = 0, line = 1, start = 1;
  for (let i = 0; i < src.length;) {
    const c = src[i];
    if (c === '#') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if (c === '"' || c === "'") {
      const quote = src.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      let j = i + quote.length;
      while (j < src.length && !src.startsWith(quote, j)) j += src[j] === '\\' ? 2 : 1;
      const piece = src.slice(i, j + quote.length);
      text += piece; line += piece.split('\n').length - 1; i = j + quote.length;
      continue;
    }
    if ('([{'.includes(c)) depth += 1;
    if (')]}'.includes(c)) depth -= 1;
    if (c === '\\' && src[i + 1] === '\n') { i += 2; line += 1; continue; }
    if (c === '\n') {
      line += 1; i += 1;
      if (depth > 0) { text += ' '; continue; }
      if (text.trim()) yield { indent: /^ */.exec(text)[0].length, text: text.trim(), line: start };
      text = ''; start = line;
      continue;
    }
    text += c; i += 1;
  }
}

// Splits at commas outside brackets and strings.
function split(s) {
  const out = [];
  let depth = 0, quote = null, from = 0;
  for (let i = 0; i <= s.length; i += 1) {
    const c = s[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") quote = c;
    else if ('([{'.includes(c ?? ' ')) depth += 1;
    else if (')]}'.includes(c ?? ' ')) depth -= 1;
    else if (c === undefined || (c === ',' && depth === 0)) { out.push(s.slice(from, i).replace(/\s+/g, ' ').trim()); from = i + 1; }
  }
  return out.filter(Boolean);
}

const docstring = (l) => {
  const m = l && /^[rR]?("""|'''|")([\s\S]*)\1$/.exec(l.text);
  if (!m) return '';
  const lines = m[2].split('\n');
  const pad = Math.min(...lines.slice(1).filter((x) => x.trim()).map((x) => /^ */.exec(x)[0].length), 80);
  return [lines[0], ...lines.slice(1).map((x) => x.slice(pad))].join('\n').trim().replace(/\\(?=["'])/g, '').replace(/``/g, '`').replace(/:\w+:`~?([^`]+)`/g, '`$1`');
};

export function pythonDeclarations(pkg) {
  const classes = new Map();
  for (const [path, src] of pkg.files) {
    if (!path.endsWith('.py')) continue;
    const lines = [...logicalLines(`${src}\n`)];
    let cls = null, decorators = [];
    lines.forEach((l, i) => {
      if (l.indent === 0) {
        decorators = [];
        const m = /^class (\w+)\s*(?:\(([\s\S]*)\))?\s*:$/.exec(l.text);
        cls = m && { name: m[1], bases: split(m[2] ?? '').map((b) => b.replace(/\[.*$/, '')), members: [], doc: docstring(lines[i + 1]) };
        if (cls && !classes.has(cls.name)) classes.set(cls.name, cls);
      }
      if (!cls) return;
      if (cls.members.at(-1)?.body && l.indent > 4) {
        const own = cls.members.at(-1);
        if (own.type === 'Any') own.type = /\b(?:return|=) ([A-Z]\w*(?:Client|Manager))\(/.exec(l.text)?.[1] ?? own.type;
        const assigned = own.name === '__init__' && /^self\.([a-z]\w*) = ([A-Z]\w*(?:Client|Manager))\(/.exec(l.text);
        if (assigned) cls.members.splice(-1, 0, { name: assigned[1], method: false, params: null, type: assigned[2], doc: { text: '' }, at: `${path}:${l.line}` });
        return;
      }
      if (l.indent !== 4) return;
      if (l.text.startsWith('@')) { decorators.push(l.text); return; }
      const def = /^(async )?def (\w+)\s*\(([\s\S]*)\)\s*(?:->\s*([\s\S]+?))?\s*:$/.exec(l.text);
      const field = !def && /^([a-z]\w*)\s*:\s*([^=]+?)(?:\s*=.*)?$/s.exec(l.text);
      const property = decorators.some((d) => /^@(property|cached_property)/.test(d));
      const skip = decorators.some((d) => /\.setter|staticmethod|overload/.test(d));
      decorators = [];
      if (skip) return;
      const type = ((def ? def[4] : field?.[2]) ?? 'None').replace(/["']/g, '').replace(/\s+/g, ' ');
      const at = `${path}:${l.line}`;
      if (def) cls.members.push({ name: def[2], method: !property, params: property ? null : split(def[3]).filter((p) => !/^(self|cls)\b/.test(p)), type, doc: { text: docstring(lines[i + 1]) }, at, body: true });
      else if (field) cls.members.push({ name: field[1], method: false, params: null, type, doc: { text: docstring(lines[i + 1]?.indent === 4 ? lines[i + 1] : null) }, at });
      else if (cls.members.length) cls.members.at(-1).body = false;
    });
  }
  function members(name, seen = new Set()) {
    const cls = classes.get(name);
    if (!cls || seen.has(name)) return [];
    const inner = new Set(seen).add(name);
    const found = new Map(cls.bases.flatMap((b) => members(b, inner)).map((m) => [m.name, m]));
    for (const m of cls.members) if (!m.name.startsWith('_')) found.set(m.name, m);
    return [...found.values()];
  }
  return { has: (name) => classes.has(name), members, doc: (name) => ({ text: classes.get(name)?.doc ?? '' }) };
}
