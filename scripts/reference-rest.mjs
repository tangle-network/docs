// The REST reference under /sandbox/api-reference, from the OpenAPI document the Sandbox API serves.
//
// Every operation gets a row and a section. The in-sandbox runtime page is written by hand: the document describes
// that prefix as one route. Fields without a description borrow the text of the same option in the TypeScript SDK.
// A page's introduction and its "Next steps" are written by hand.
import { allPages, cell, readPage, writeRegion } from './published.mjs';
import { declarations, firstParagraph } from './ts-declarations.mjs';

const DOCUMENT = 'https://sandbox.tangle.tools/openapi.json';
const DIR = 'sandbox/api-reference';
// Which page documents which tags. A tag that is on no list goes to the last page.
const PAGES = [
  ['sandboxes', ['Sandboxes']],
  ['gpu', ['GPU']],
  ['sessions', ['Sessions', 'Durable plans', 'Backends', 'Intelligence']],
  ['account', ['Account', 'Usage', 'Billing', 'Pricing', 'Notifications', 'Sign-in', 'Service']],
  ['e2b', ['E2B compatibility']],
  ['fleets', ['Fleets']],
  ['lines-and-teams', ['Lines', 'Teams']],
  ['resources', ['Jobs', 'Volumes', 'Templates', 'Public templates', 'Images', 'Instances', 'Secrets', 'SSH keys', 'Startup scripts']],
];
// A request body and the SDK type with the same fields.
const SDK_TYPES = { 'POST /v1/sandboxes': 'CreateSandboxOptions' };
// What Tangle promises on privacy, HIPAA, retention and prices stands on one page; these fields point there.
// The snapshot pages say what is kept and how long, so `storage` only says what it is.
const OWNED = {
  compliance: 'See [Security](/sandbox/security).',
  privacy: 'See [Security](/sandbox/security).',
  deleteAfterStoppedSeconds: 'See [Lifecycle](/sandbox/lifecycle).',
  storage: 'Your own S3, GCS or R2 bucket.',
};
const LEFT_OUT = / Snapshots written to your own storage stay in your bucket\./g;
// First path segments that belong to other Tangle services: Platform, Router and Intelligence.
const OTHER_SERVICES = new Set(['hub', 'keys', 'workflows', 'hooks', 'runs', 'models', 'traces', 'collaboration']);
const METHODS = ['get', 'head', 'post', 'put', 'patch', 'delete'];
const MAX_NESTED = 10;

const words = (s) => cell(s.replace(/\bcells?\b/g, (w) => (w === 'cells' ? 'regions' : 'region')));
const isRetired = (op) => /\bretired\b/.test(op.summary ?? '');

function read([doc, sdk]) {
  const api = doc.json;
  const at = (ref) => ref.slice(2).split('/').reduce((v, k) => v?.[decodeURIComponent(k).replace(/~1/g, '/').replace(/~0/g, '~')], api);
  const deref = (s, depth = 0) => {
    if (!s?.$ref || depth > 5) return s ?? {};
    const { $ref, ...rest } = s;
    const target = deref(at($ref), depth + 1);
    return { ...target, ...rest };
  };
  const types = declarations(sdk);
  const ops = Object.entries(api.paths).flatMap(([path, item]) => METHODS.filter((m) => item[m]).map((m) => ({ key: `${m.toUpperCase()} ${path}`, path, method: m.toUpperCase(), ...item[m], parameters: [...(item.parameters ?? []), ...(item[m].parameters ?? [])] })));
  return { api, ops, deref, types };
}

export function typeText(schema, deref) {
  const s = deref(schema);
  if (s.const !== undefined) return JSON.stringify(s.const);
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(' | ');
  const any = s.oneOf ?? s.anyOf;
  if (any) return [...new Set(any.map((x) => typeText(x, deref)))].join(' or ');
  if (s.allOf) return typeText(s.allOf[0], deref);
  if (Array.isArray(s.type)) return s.type.join(' or ');
  if (s.type === 'array') return s.items ? `array of ${typeText(s.items, deref)}` : 'array';
  return s.type ?? (s.properties ? 'object' : 'any');
}

function limits(s) {
  const n = (v) => v.toLocaleString('en-US');
  const out = [];
  const [lo, hi, unit] = s.type === 'array' ? [s.minItems, s.maxItems, ' items'] : s.type === 'string' ? [s.minLength > 1 ? s.minLength : undefined, s.maxLength, ' characters'] : [s.minimum, s.maximum < Number.MAX_SAFE_INTEGER ? s.maximum : undefined, ''];
  const low = lo > -Number.MAX_SAFE_INTEGER ? lo : undefined;
  if (low !== undefined && hi !== undefined) out.push(`${n(low)} to ${n(hi)}${unit}.`);
  else if (hi !== undefined) out.push(`At most ${n(hi)}${unit}.`);
  else if (low !== undefined && low !== 0) out.push(`At least ${n(low)}${unit}.`);
  if (s.default !== undefined && typeof s.default !== 'object') out.push(`Default \`${JSON.stringify(s.default)}\`.`);
  return out.join(' ');
}
const sentence = (s) => (!s || /[.!?:]$/.test(s) ? s : `${s}.`);
const describe = (s, fallback = '') => { const text = s.description || fallback, extra = limits(s); return words([extra ? sentence(text) : text, extra].filter(Boolean).join(' ')); };
const typeCell = (t) => t.replace(/\|/g, '\\|').replace(/[<{}]/g, (c) => ({ '<': '&lt;', '{': '&#123;', '}': '&#125;' })[c]);

function fieldRows(schema, deref, fallback, prefix = '', depth = 0) {
  const s = deref(schema);
  return Object.entries(s.properties ?? {}).flatMap(([name, value]) => {
    const f = deref(value);
    const row = `| \`${prefix}${name}\` | ${typeCell(typeText(f, deref))} | ${s.required?.includes(name) ? 'Yes' : 'No'} | ${describe(f, fallback(`${prefix}${name}`))} |`;
    const inner = depth === 0 && f.properties && Object.keys(f.properties).length <= MAX_NESTED ? fieldRows(f, deref, fallback, `${name}.`, 1) : [];
    return [row, ...inner];
  });
}
const FIELDS = ['| Field | Type | Required | Description |', '|---|---|---|---|'];

function bodyLines(op, { deref, types }) {
  const out = [];
  for (const [type, { schema }] of Object.entries(op.requestBody?.content ?? {})) {
    const s = deref(schema);
    const shapes = (s.oneOf ?? s.anyOf ?? []).map(deref).filter((x) => x.properties);
    const sdk = new Map((SDK_TYPES[op.key] ? types.members(SDK_TYPES[op.key]) : []).map((m) => [m.name, OWNED[m.name] ?? firstParagraph(m.doc.text)]));
    const fallback = (name) => sdk.get(name) ?? '';
    const label = `Request body (\`${type}\`)`;
    if (s.properties) out.push('', `${label}:`, '', ...FIELDS, ...fieldRows(s, deref, fallback));
    else if (shapes.length > 1) shapes.forEach((shape, i) => {
      const fixed = Object.entries(shape.properties).filter(([, v]) => { const x = deref(v); return x.const !== undefined || x.enum?.length === 1; }).map(([k, v]) => `\`${k}: ${typeText(v, deref)}\``);
      out.push('', `${label}, ${fixed.length ? `with ${fixed.join(' and ')}` : `form ${i + 1} of ${shapes.length}`}:`, '', ...FIELDS, ...fieldRows(shape, deref, fallback));
    });
    else out.push('', `${label}: ${typeCell(typeText(s, deref))}. ${describe(s)}`.trimEnd());
  }
  return out;
}

const SCHEMES = { E2BApiKey: 'an API key in `X-API-Key`', BearerAuth: 'an API key as a bearer token', SessionCookie: 'a browser session cookie' };
function authLine(op, api) {
  const security = op.security ?? api.security ?? [];
  if (!security.length || security.some((s) => !Object.keys(s).length)) return 'No key needed.';
  const names = security.map((s) => Object.keys(s).join('+'));
  if (names.join() === 'BearerAuth') return '';
  return `Authentication: ${names.map((n) => SCHEMES[n] ?? n).join(' or ')}.`;
}

function render(op, model) {
  const { deref, api } = model;
  const out = [`### ${words(op.summary ?? op.key)}`, '', `\`${op.key}\``];
  if (op.description) out.push('', words(op.description.replace(LEFT_OUT, '')));
  const auth = authLine(op, api);
  if (auth) out.push('', auth);
  const params = op.parameters.map(deref);
  if (params.length) out.push('', '| Parameter | In | Required | Type | Description |', '|---|---|---|---|---|', ...params.map((p) => { const s = deref(p.schema); return `| \`${p.name}\` | ${p.in} | ${p.required ? 'Yes' : 'No'} | ${typeCell(typeText(s, deref))} | ${describe({ ...s, description: p.description ?? s.description })} |`; }));
  out.push(...bodyLines(op, model));
  out.push('', '| Status | Meaning |', '|---|---|');
  for (const [status, r] of Object.entries(op.responses)) {
    const res = deref(r);
    const body = deref(res.content?.['application/json']?.schema);
    const fields = /^2/.test(status) ? Object.keys(body.properties ?? {}) : [];
    out.push(`| ${status} | ${words([fields.length ? sentence(res.description) : res.description, fields.length ? `Fields: ${fields.map((f) => `\`${f}\``).join(', ')}.` : ''].filter(Boolean).join(' '))} |`);
  }
  return out;
}

function write(model) {
  const known = new Set(PAGES.flatMap(([, tags]) => tags));
  const shown = model.ops.filter((op) => !isRetired(op));
  const changed = [];
  PAGES.forEach(([name, tags], i) => {
    const last = i === PAGES.length - 1;
    const extra = last ? [...new Set(shown.flatMap((op) => op.tags ?? []))].filter((t) => !known.has(t)) : [];
    const out = [];
    for (const tag of [...tags, ...extra]) {
      const ops = shown.filter((op) => op.tags?.[0] === tag);
      if (!ops.length) continue;
      out.push('', `## ${tag}`, '', '| Route | Does |', '|---|---|', ...ops.map((op) => `| \`${op.key}\` | ${words(op.summary ?? '')} |`));
      for (const op of ops) out.push('', ...render(op, model));
    }
    if (writeRegion(`${DIR}/${name}.mdx`, 'rest', out.join('\n'))) changed.push(`${DIR}/${name}.mdx`);
  });
  return changed;
}

// Every route a Sandbox page names as `METHOD /v1/...` must be in the document.
function problems({ ops }) {
  const routes = ops.map((op) => [op.method, op.path.split('/')]);
  const matches = (method, path) => {
    const parts = path.split('/');
    return routes.some(([m, r]) => m === method && r.every((seg, i) => (/^\{/.test(seg) ? parts[i] !== undefined : seg === parts[i])) && (parts.length === r.length || r.at(-1) === '{path}'));
  };
  const found = [];
  for (const { page, lines } of allPages()) {
    if (!page.startsWith('sandbox/')) continue;
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/`(GET|HEAD|POST|PUT|PATCH|DELETE) (\/(?:v1|e2b)\/[^`\s?]*)[^`]*`/g)) if (!OTHER_SERVICES.has(m[2].split('/')[2]) && !matches(m[1], m[2])) found.push(`pages/${page}:${i + 1}: the API has no route \`${m[1]} ${m[2]}\`; use one from pages/sandbox/api-reference, or delete the line`);
    });
  }
  return found;
}

export const reference = {
  name: 'REST routes',
  packages: [DOCUMENT, '@tangle-network/sandbox'],
  read,
  write,
  problems,
};
