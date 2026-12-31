// The command tree of the published CLI, read from its bundle without running it.
//
// The CLI builds its tree with commander in createProgram(). This file follows that code with a small evaluator: it
// knows strings, arrays, objects, functions and the commander calls that declare commands, and nothing else, so no
// code from the package runs in the site's build. A value it cannot follow becomes UNKNOWN.
import { posix } from 'node:path';
import ts from 'typescript';

const K = ts.SyntaxKind;
const UNKNOWN = Symbol('unknown');
const LAZY = new Set(['action', 'hook', 'exitOverride', 'configureOutput', 'configureHelp', 'addHelpText', 'preAction']);
const words = (s) => String(s ?? '').split(/\s+/).filter(Boolean);

class Command {
  constructor(spec) {
    const [name, ...args] = words(spec);
    Object.assign(this, { name, args, options: [], subs: [], aliases: [], description: '', hidden: false, runs: false, anyOption: false });
  }
}
class Option {
  constructor(flags, description) {
    Object.assign(this, { flags, description, default: undefined, choices: null, hidden: false, required: false });
  }
}
class Argument { constructor(spec) { this.spec = spec; } }

export function commandTree(packages) {
  const modules = new Map();

  // ---------- modules ----------
  function resolve(from, spec) {
    if (spec.startsWith('.')) return { pkg: from.pkg, path: posix.join(posix.dirname(from.path), spec) };
    const pkg = packages.find((p) => spec === p.name || spec.startsWith(`${p.name}/`));
    if (!pkg) return null;
    const entry = JSON.parse(pkg.files.get('package.json')).exports?.[`.${spec.slice(pkg.name.length)}`];
    const path = typeof entry === 'string' ? entry : entry?.default ?? entry?.import;
    return path ? { pkg, path: posix.normalize(path) } : null;
  }
  function load(pkg, path) {
    const key = `${pkg.name}/${path}`;
    if (modules.has(key)) return modules.get(key);
    const src = pkg.files.get(path);
    if (src === undefined) return null;
    const m = { pkg, path, vars: new Map(), exports: new Map(), imports: new Map(), stars: [] };
    modules.set(key, m);
    const file = ts.createSourceFile(path, src, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    for (const s of file.statements) {
      if (s.kind === K.ImportDeclaration) {
        const from = s.moduleSpecifier.text;
        const named = s.importClause?.namedBindings;
        if (s.importClause?.name) m.imports.set(s.importClause.name.text, { from, name: 'default' });
        if (named?.kind === K.NamedImports) for (const e of named.elements) m.imports.set(e.name.text, { from, name: (e.propertyName ?? e.name).text });
      } else if (s.kind === K.FunctionDeclaration) {
        m.vars.set(s.name.text, s);
        if (s.modifiers?.some((x) => x.kind === K.ExportKeyword)) m.exports.set(s.name.text, { local: s.name.text });
      } else if (s.kind === K.VariableStatement) {
        for (const d of s.declarationList.declarations) {
          if (d.name.kind !== K.Identifier) continue;
          m.vars.set(d.name.text, d.initializer);
          if (s.modifiers?.some((x) => x.kind === K.ExportKeyword)) m.exports.set(d.name.text, { local: d.name.text });
        }
      } else if (s.kind === K.ExportDeclaration) {
        const from = s.moduleSpecifier?.text;
        if (!s.exportClause) m.stars.push(from);
        else if (s.exportClause.elements) for (const e of s.exportClause.elements) m.exports.set(e.name.text, { from, local: (e.propertyName ?? e.name).text });
      }
    }
    return m;
  }
  function exported(m, name) {
    const e = m.exports.get(name);
    if (!e) {
      for (const from of m.stars) {
        const at = resolve(m, from);
        const v = at && load(at.pkg, at.path) ? exported(load(at.pkg, at.path), name) : UNKNOWN;
        if (v !== UNKNOWN) return v;
      }
      return UNKNOWN;
    }
    if (!e.from) return lookup(e.local, m, null);
    const at = resolve(m, e.from);
    const target = at && load(at.pkg, at.path);
    return target ? exported(target, e.local) : UNKNOWN;
  }

  // ---------- evaluator ----------
  const busy = new Set();
  const values = new Map();
  function lookup(name, m, scope) {
    for (let s = scope; s; s = s.parent) if (s.vars.has(name)) return s.vars.get(name);
    if (m.vars.has(name)) {
      const node = m.vars.get(name);
      if (node?.kind === K.FunctionDeclaration) return { fn: node, m, scope: null };
      const key = `${m.pkg.name}/${m.path}#${name}`;
      if (values.has(key)) return values.get(key);
      if (busy.has(key)) return UNKNOWN;
      busy.add(key);
      const v = evaluate(node, m, null);
      busy.delete(key);
      values.set(key, v);
      return v;
    }
    const imp = m.imports.get(name);
    if (!imp) return UNKNOWN;
    if (imp.from === 'commander') return { commander: imp.name };
    const at = resolve(m, imp.from);
    const target = at && load(at.pkg, at.path);
    return target ? exported(target, imp.name) : UNKNOWN;
  }
  const text = (v) => (v === UNKNOWN || v === undefined || (v && typeof v === 'object') ? '\u0000' : String(v));
  const known = (v) => v && v !== UNKNOWN && typeof v === 'object' && !v.fn && !v.commander;

  function bind(pattern, value, scope, m) {
    if (pattern.kind === K.Identifier) scope.vars.set(pattern.text, value);
    else for (const e of pattern.elements ?? []) {
      if (!e.name) continue;
      const i = pattern.elements.indexOf(e);
      let v = UNKNOWN;
      if (pattern.kind === K.ArrayBindingPattern) v = Array.isArray(value) ? value[i] : UNKNOWN;
      else if (known(value)) v = value[(e.propertyName ?? e.name).text];
      if (v === undefined && e.initializer) v = evaluate(e.initializer, m, scope);
      bind(e.name, v, scope, m);
    }
  }
  const depth = new Map();
  function call(f, args) {
    if (!f?.fn || (depth.get(f.fn) ?? 0) > 3) return UNKNOWN;
    depth.set(f.fn, (depth.get(f.fn) ?? 0) + 1);
    const scope = { vars: new Map(), parent: f.scope };
    f.fn.parameters.forEach((p, i) => bind(p.name, p.dotDotDotToken ? args.slice(i) : args[i] === undefined && p.initializer ? evaluate(p.initializer, f.m, scope) : args[i], scope, f.m));
    const body = f.fn.body;
    const result = body.kind === K.Block ? run(body.statements, f.m, scope)?.value : evaluate(body, f.m, scope);
    depth.set(f.fn, depth.get(f.fn) - 1);
    return result;
  }
  const block = (s) => (s.kind === K.Block ? s.statements : [s]);
  // Runs statements; returns { value } once a return statement is certain to be reached.
  function run(statements, m, scope) {
    for (const s of statements) if (s.kind === K.FunctionDeclaration) scope.vars.set(s.name.text, { fn: s, m, scope });
    for (const s of statements) {
      if (s.kind === K.VariableStatement) for (const d of s.declarationList.declarations) bind(d.name, d.initializer ? evaluate(d.initializer, m, scope) : undefined, scope, m);
      else if (s.kind === K.ExpressionStatement) evaluate(s.expression, m, scope);
      else if (s.kind === K.ReturnStatement) return { value: s.expression ? evaluate(s.expression, m, scope) : undefined };
      else if (s.kind === K.Block) { const r = run(s.statements, m, { vars: new Map(), parent: scope }); if (r) return r; }
      else if (s.kind === K.IfStatement) {
        const test = evaluate(s.expression, m, scope);
        const branch = test === UNKNOWN || test ? s.thenStatement : s.elseStatement;
        const r = branch && run(block(branch), m, { vars: new Map(), parent: scope });
        if (r && test !== UNKNOWN) return r;
      } else if (s.kind === K.ForOfStatement) {
        const list = evaluate(s.expression, m, scope);
        if (Array.isArray(list)) for (const item of list) {
          const inner = { vars: new Map(), parent: scope };
          bind(s.initializer.declarations[0].name, item, inner, m);
          run(block(s.statement), m, inner);
        }
      }
    }
    return null;
  }

  function evaluate(n, m, scope) {
    if (!n) return undefined;
    const ev = (x) => evaluate(x, m, scope);
    switch (n.kind) {
      case K.StringLiteral: case K.NoSubstitutionTemplateLiteral: return n.text;
      case K.NumericLiteral: return Number(n.text);
      case K.TrueKeyword: return true;
      case K.FalseKeyword: return false;
      case K.NullKeyword: return null;
      case K.VoidExpression: return undefined;
      case K.ParenthesizedExpression: case K.AwaitExpression: return ev(n.expression);
      case K.TemplateExpression: return n.head.text + n.templateSpans.map((s) => text(ev(s.expression)) + s.literal.text).join('');
      case K.Identifier: return n.text === 'undefined' ? undefined : lookup(n.text, m, scope);
      case K.ArrowFunction: case K.FunctionExpression: return { fn: n, m, scope };
      case K.ArrayLiteralExpression: return n.elements.flatMap((e) => { if (e.kind !== K.SpreadElement) return [ev(e)]; const v = ev(e.expression); return Array.isArray(v) ? v : []; });
      case K.ObjectLiteralExpression: {
        const o = {};
        for (const p of n.properties) {
          if (p.kind === K.SpreadAssignment) { const v = ev(p.expression); if (known(v)) Object.assign(o, v); }
          else if (p.name.text !== undefined) o[p.name.text] = p.kind === K.PropertyAssignment ? ev(p.initializer) : p.kind === K.ShorthandPropertyAssignment ? ev(p.name) : UNKNOWN;
        }
        return o;
      }
      case K.ConditionalExpression: { const t = ev(n.condition); return ev(t === UNKNOWN || t ? n.whenTrue : n.whenFalse); }
      case K.PrefixUnaryExpression: { const v = ev(n.operand); return v === UNKNOWN ? v : n.operator === K.ExclamationToken ? !v : n.operator === K.MinusToken ? -v : UNKNOWN; }
      case K.BinaryExpression: return binary(n, m, scope);
      case K.PropertyAccessExpression: { const o = ev(n.expression); return known(o) && Object.hasOwn(o, n.name.text) ? o[n.name.text] : UNKNOWN; }
      case K.ElementAccessExpression: { const o = ev(n.expression), k = ev(n.argumentExpression); return known(o) && typeof k !== 'symbol' && Object.hasOwn(o, k) ? o[k] : UNKNOWN; }
      case K.NewExpression: {
        const c = ev(n.expression), a = (n.arguments ?? []).map(ev);
        if (c?.commander === 'Command') return new Command(a[0]);
        if (c?.commander === 'Option') return new Option(a[0], a[1]);
        if (c?.commander === 'Argument') return new Argument(a[0]);
        return n.expression.text === 'Set' && Array.isArray(a[0]) ? [...new Set(a[0])] : UNKNOWN;
      }
      case K.CallExpression: return callExpression(n, m, scope);
      default: return UNKNOWN;
    }
  }
  function binary(n, m, scope) {
    const op = n.operatorToken.kind;
    const l = op === K.EqualsToken ? undefined : evaluate(n.left, m, scope);
    const r = () => evaluate(n.right, m, scope);
    switch (op) {
      case K.CommaToken: return r();
      case K.EqualsToken: { const v = r(); for (let s = scope; s; s = s.parent) if (s.vars.has(n.left.text)) { s.vars.set(n.left.text, v); break; } return v; }
      case K.BarBarToken: return l === UNKNOWN ? r() : l || r();
      case K.AmpersandAmpersandToken: return l === UNKNOWN ? r() : l && r();
      case K.QuestionQuestionToken: return l === UNKNOWN ? r() : l ?? r();
      default: {
        const v = r();
        if (l === UNKNOWN || v === UNKNOWN || typeof l === 'object' || typeof v === 'object') return UNKNOWN;
        return ({ [K.PlusToken]: () => l + v, [K.MinusToken]: () => l - v, [K.AsteriskToken]: () => l * v, [K.SlashToken]: () => l / v, [K.EqualsEqualsEqualsToken]: () => l === v, [K.ExclamationEqualsEqualsToken]: () => l !== v }[op] ?? (() => UNKNOWN))();
      }
    }
  }
  function callExpression(n, m, scope) {
    const args = () => n.arguments.flatMap((x) => (x.kind === K.SpreadElement ? [evaluate(x.expression, m, scope)].flat() : [evaluate(x, m, scope)]));
    if (n.expression.kind !== K.PropertyAccessExpression) {
      if (n.expression.text === 'String') return text(args()[0]);
      const f = evaluate(n.expression, m, scope);
      return f?.fn ? call(f, args()) : UNKNOWN;
    }
    const target = n.expression.expression, method = n.expression.name.text;
    const o = evaluate(target, m, scope);
    if (o instanceof Command) return onCommand(o, method, LAZY.has(method) ? [] : args());
    const a = args();
    if (o instanceof Option) {
      if (method === 'choices') o.choices = a[0];
      if (method === 'default') o.default = a[0];
      if (method === 'hideHelp') o.hidden = true;
      if (method === 'makeOptionMandatory') o.required = true;
      return o;
    }
    if (o instanceof Argument) return o;
    if (target.text === 'Object' && known(a[0])) return { keys: Object.keys, values: Object.values, entries: Object.entries, freeze: (x) => x }[method]?.(a[0]) ?? UNKNOWN;
    if (Array.isArray(o)) {
      if (method === 'join') return o.map(text).join(a[0] ?? ',');
      if (method === 'map') return a[0]?.fn ? o.map((x, i) => call(a[0], [x, i])) : UNKNOWN;
      if (method === 'filter') return a[0]?.fn ? o.filter((x) => { const r = call(a[0], [x]); return r === UNKNOWN || r; }) : UNKNOWN;
      if (method === 'forEach') { if (a[0]?.fn) o.forEach((x, i) => call(a[0], [x, i])); return undefined; }
      if (method === 'includes') return o.includes(a[0]);
      if (method === 'slice') return o.slice(...a);
      if (method === 'concat') return o.concat(...a);
    }
    if (typeof o === 'string' && ['toLowerCase', 'toUpperCase', 'trim'].includes(method)) return o[method]();
    return UNKNOWN;
  }

  // ---------- commander ----------
  function onCommand(c, method, a) {
    switch (method) {
      case 'command': { const sub = new Command(a[0]); if (a[1]?.hidden) sub.hidden = true; c.subs.push(sub); return sub; }
      case 'addCommand': if (a[0] instanceof Command) { c.subs.push(a[0]); if (a[1]?.hidden) a[0].hidden = true; } return c;
      case 'name': if (a.length) c.name = a[0]; return c;
      case 'description': if (a.length) c.description = text(a[0]); return c;
      case 'alias': c.aliases.push(a[0]); return c;
      case 'aliases': c.aliases.push(...a[0]); return c;
      case 'argument': c.args.push(text(a[0])); return c;
      case 'arguments': c.args.push(...words(a[0])); return c;
      case 'addArgument': if (a[0] instanceof Argument) c.args.push(text(a[0].spec)); return c;
      case 'addOption': if (a[0] instanceof Option) c.options.push(a[0]); return c;
      case 'option': case 'requiredOption': {
        const o = new Option(text(a[0]), text(a[1]));
        o.required = method === 'requiredOption';
        // option(flags, description, default) or option(flags, description, parser, default)
        const parsed = a[2]?.fn || a[2] === UNKNOWN || a[2]?.commander;
        o.default = parsed ? a[3] : a[2];
        c.options.push(o);
        return c;
      }
      case 'action': c.runs = true; return c;
      case 'allowUnknownOption': c.anyOption = true; return c;
      default: return c;
    }
  }

  const [cli] = packages;
  const find = (re) => [...cli.files.keys()].filter((p) => re.test(p)).sort();
  const start = find(/^dist\/program-[\w-]+\.mjs$/).map((p) => load(cli, p)).find((m) => m.exports.has('createProgram'));
  const root = start && call(exported(start, 'createProgram'), []);
  if (!(root instanceof Command)) throw new Error('cli-tree: cannot read createProgram() in the CLI bundle; update scripts/cli-tree.mjs');
  // `tangle graph` registers its commands on first use, from its own file.
  const graph = root.subs.find((s) => s.name === 'graph');
  for (const p of graph && !graph.subs.length ? find(/^dist\/graph-[\w-]+\.mjs$/) : []) {
    if (graph.subs.length || !cli.files.get(p).includes('registerGraphCommands')) continue;
    const f = exported(load(cli, p), 'registerGraphCommands');
    if (f?.fn) call(f, [graph]);
  }
  root.name = 'tangle';

  const commands = [];
  (function walk(c, paths, inherited) {
    if (c.hidden) return;
    // Every way to type the command: its own name and its aliases, under each name of its parent.
    const names = paths.flatMap((p) => [c.name, ...c.aliases].map((n) => `${p} ${n}`.trim()));
    const choices = (o) => (Array.isArray(o.choices) && o.choices.every((x) => typeof x === 'string') ? o.choices : []);
    const options = c.options.filter((o) => !o.hidden).map((o) => ({ flags: o.flags, description: o.description ?? '', default: o.default === UNKNOWN ? undefined : o.default, choices: choices(o), required: o.required }));
    const accepted = c.options.map((o) => o.flags);
    commands.push({ path: names[0], aliases: names.slice(1), args: c.args, description: c.description, options, accepted: [...inherited, ...accepted], runs: c.runs, group: c.subs.length > 0, anyOption: c.anyOption });
    for (const s of c.subs) walk(s, names, [...inherited, ...accepted]);
  })(root, [''], []);
  const unread = commands.flatMap((c) => [c.description, ...c.args, ...c.options.flatMap((o) => [o.flags, o.description])].filter((t) => t.includes('\u0000')).map((t) => `${c.path}: ${t.replaceAll('\u0000', '?').slice(0, 160)}`));
  if (unread.length) throw new Error(`cli-tree: cannot read these texts in the CLI bundle; update scripts/cli-tree.mjs:\n- ${unread.join('\n- ')}`);
  return commands;
}
