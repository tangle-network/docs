#!/usr/bin/env node
// Reads the Sandbox size limits from the published TypeScript SDK and writes data/sandbox-limits.json, which
// /sandbox/limits renders through <SandboxLimit name="..." />. The SDK bundles the same contract constants the
// service enforces (agent-container packages/runtime-contracts), so the page shows what users install.
//
//   node scripts/sandbox-limits.mjs     (yarn build runs it before `next build`)
//
// A missing constant fails the build: the SDK renamed or dropped it, and the page must change with it.
// The plan limits come from id.tangle.tools/v1/plans, which is generated from the values the service enforces, and
// the price of one machine from the live rate card.
// If a source cannot be reached, its committed values are kept and the build says so.
import { readFileSync, writeFileSync } from 'node:fs';
import { getJson, npmPackage } from './published.mjs';

const PACKAGE = '@tangle-network/sandbox';
const OUT = new URL('../data/sandbox-limits.json', import.meta.url);
const PLANS = 'https://id.tangle.tools/v1/plans';
const RATES = 'https://sandbox.tangle.tools/v1/pricing/sandboxes';
// Constant name in the SDK bundle -> how the value is read ("bytes", "count" or "ms").
export const LIMITS = {
  SANDBOX_PROXY_REQUEST_MAX_BYTES: 'bytes',
  FILE_DECODED_WRITE_MAX_BYTES: 'bytes',
  FILE_MULTIPART_UPLOAD_MAX_BYTES: 'bytes',
  FILE_UPLOAD_SESSION_MAX_BYTES: 'bytes',
  FILE_UPLOAD_PART_MAX_BYTES: 'bytes',
  BATCH_MAX_TASKS: 'count',
  BATCH_MAX_MESSAGE_LENGTH: 'count',
  BATCH_MAX_REQUEST_BYTES: 'bytes',
  BATCH_MAX_CONTEXT_BYTES: 'bytes',
  BATCH_MAX_PROFILE_BYTES: 'bytes',
  BATCH_MAX_TIMEOUT_MS: 'ms',
};

export function formatValue(n, kind) {
  const group = (v) => v.toLocaleString('en-US');
  if (kind === 'count') return group(n);
  if (kind === 'ms') return `${group(n)} ms`;
  for (const [unit, size] of [['GiB', 1024 ** 3], ['MiB', 1024 ** 2], ['KiB', 1024]]) if (n >= size && n % size === 0) return `${group(n / size)} ${unit}`;
  return `${group(n)} bytes`;
}

// Evaluates `const NAME = <arithmetic over numbers and other constants>;` from the bundle's JavaScript.
export function readConstants(files) {
  const exprs = new Map();
  for (const src of files) {
    for (const m of src.matchAll(/\bconst ([A-Za-z_][\w$]*) = ([^;\n]+);/g)) {
      const name = m[1].replace(/\$\d+$/, '');
      if (/^[\w$\s*+\-().]+$/.test(m[2]) && !exprs.has(`${name}\u0000${m[2]}`)) {
        exprs.set(`${name}\u0000${m[2]}`, [name, m[2]]);
      }
    }
  }
  const byName = new Map();
  for (const [name, expr] of exprs.values()) byName.set(name, [...(byName.get(name) ?? []), expr]);
  const evaluate = (name, depth = 0) => {
    const candidates = byName.get(name);
    if (!candidates || depth > 8) return undefined;
    const values = new Set(candidates.map((expr) => {
      const arith = expr.replace(/\d+(?:\.\d+)?(?:e\d+)?|[A-Za-z_$][\w$]*/g, (id) => {
        if (/^\d/.test(id)) return id;
        const v = evaluate(id.replace(/\$\d+$/, ''), depth + 1);
        return v === undefined ? 'NaN' : String(v);
      });
      if (!/^[\d\s*+\-().e]+$/.test(arith)) return NaN;
      return Function(`"use strict"; return (${arith});`)();
    }).filter((v) => Number.isFinite(v)));
    if (values.size > 1) throw new Error(`${name} has more than one value in the SDK: ${[...values].join(', ')}`);
    return values.size ? [...values][0] : undefined;
  };
  return evaluate;
}

// Each plan's monthly price and how many sandboxes it runs at once, in the service's own words.
export function planValues(plans) {
  const values = {};
  for (const plan of plans) {
    const running = plan.features.find((f) => /\bsandboxes\b/i.test(f));
    if (!running) throw new Error(`sandbox-limits: ${PLANS} no longer says how many sandboxes ${plan.name} runs at once`);
    const key = plan.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    values[`PLAN_${key}_RUNNING`] = { value: plan.limits.concurrent, text: running };
    values[`PLAN_${key}_MONTHLY`] = { value: plan.monthlyPriceCents, text: `$${(plan.monthlyPriceCents / 100).toFixed(2).replace(/\.00$/, '')}` };
  }
  return values;
}

// The size named Small for one hour: 2 vCPU, 4 GiB of memory and 20 GiB of disk, as `GET /v1/shapes` and tangle.tools have it.
export function machineValue(card) {
  const { cpuCoreHourUsd, memoryGBHourUsd, diskGBHourUsd, minChargeHourUsd } = card.pools.general;
  const hour = Math.max(minChargeHourUsd, 2 * cpuCoreHourUsd + 4 * memoryGBHourUsd + 20 * diskGBHourUsd);
  if (!Number.isFinite(hour)) throw new Error(`sandbox-limits: ${RATES} has no general pool price`);
  return { MACHINE_2_VCPU_4_GIB_20_GIB_HOUR: { value: hour, text: `$${hour.toFixed(4)}` } };
}

async function main() {
  const kept = JSON.parse(readFileSync(OUT, 'utf8'));
  const [plans, card] = await Promise.all([getJson(PLANS), getJson(RATES)]);
  const keep = (url, pattern) => {
    console.warn(`sandbox-limits: ${url} unreachable; keeping its committed values`);
    return Object.fromEntries(Object.entries(kept.values).filter(([name]) => pattern.test(name)));
  };
  const live = {
    ...(plans?.data ? planValues(plans.data) : keep(PLANS, /^PLAN_/)),
    ...(card?.pools ? machineValue(card) : keep(RATES, /^MACHINE_/)),
  };
  const sdk = await npmPackage(PACKAGE);
  if (!sdk) {
    writeFileSync(OUT, `${JSON.stringify({ ...kept, values: { ...kept.values, ...live } }, null, 2)}\n`);
    console.warn(`sandbox-limits: npm unreachable; keeping data/sandbox-limits.json from ${PACKAGE}@${kept.version}`);
    return;
  }
  const files = [...sdk.files].filter(([p]) => /^dist\/.*\.js$/.test(p)).map(([, text]) => text);
  const evaluate = readConstants(files);
  const values = {};
  const missing = [];
  for (const [name, kind] of Object.entries(LIMITS)) {
    const v = evaluate(name);
    if (v === undefined) missing.push(name);
    else values[name] = { value: v, text: formatValue(v, kind) };
  }
  if (missing.length) throw new Error(`sandbox-limits: ${PACKAGE}@${sdk.version} has no ${missing.join(', ')}; update scripts/sandbox-limits.mjs and pages/sandbox/limits.mdx`);
  writeFileSync(OUT, `${JSON.stringify({ package: PACKAGE, version: sdk.version, values: { ...values, ...live } }, null, 2)}\n`);
  console.log(`sandbox-limits: ${Object.keys(values).length} limits from ${PACKAGE}@${sdk.version}`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  main().catch((error) => { console.error(error.message); process.exit(1); });
}
