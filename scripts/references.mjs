#!/usr/bin/env node
// Writes the reference tables from the published packages into the pages, and fails when a page disagrees with them.
//
//   node scripts/references.mjs     (yarn build runs it before `next build`)
//
// The tables are committed, so a pull request shows what readers get. Every build reads the newest published version
// and writes them again, so the site follows a release without a commit. Run it before you commit a change to a page
// it writes. If npm cannot be reached, the committed tables are kept and the build says so.
//
// Each reference exports { name, package, read(package), regions(model, version), problems(model) }.
// problems() returns lines that start with file:line; any of them fails the build.
import { npmPackage, writeRegion } from './published.mjs';
import { reference as errors } from './reference-errors.mjs';

const REFERENCES = [errors];

async function main() {
  const packages = new Map();
  const found = [];
  for (const ref of REFERENCES) {
    if (!packages.has(ref.package)) packages.set(ref.package, await npmPackage(ref.package));
    const pkg = packages.get(ref.package);
    if (!pkg) {
      console.warn(`references: npm unreachable; keeping the committed ${ref.name} and not checking them`);
      continue;
    }
    const model = ref.read(pkg);
    const changed = ref.regions(model, pkg.version).filter((r) => writeRegion(r.page, r.region, r.body)).map((r) => r.page);
    console.log(`references: ${ref.name} from ${pkg.name}@${pkg.version}; ${changed.length ? `wrote ${[...new Set(changed)].join(', ')}` : 'no change'}`);
    found.push(...ref.problems(model));
  }
  if (found.length) throw new Error(`references: the pages disagree with the published packages:\n- ${found.join('\n- ')}`);
}

main().catch((error) => { console.error(error.message); process.exit(1); });
