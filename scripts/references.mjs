#!/usr/bin/env node
// Writes the reference tables from the published packages into the pages, and fails when a page disagrees with them.
//
//   node scripts/references.mjs     (yarn build runs it before `next build`)
//
// The tables are committed, so a pull request shows what readers get. Every build reads the newest published version
// and writes them again, so the site follows a release without a commit. Run it before you commit a change to a page
// it writes. If a package cannot be reached, the committed tables are kept and the build says so.
//
// Each reference exports { name, packages, read(packages), write(model, version), problems(model), notes?(model) }: the
// version is the first package's and write() returns the pages it changed. problems() returns lines that start with
// file:line, each a thing that misleads a reader; any problem fails the build. notes() are for us and only get logged.
import { npmPackage, publishedJson, pythonPackage } from './published.mjs';
import { reference as cli } from './reference-cli.mjs';
import { reference as errors } from './reference-errors.mjs';
import { reference as rest } from './reference-rest.mjs';
import { reference as sdk } from './reference-sdk.mjs';

const REFERENCES = [errors, cli, rest, sdk];

const load = (name) => (name.startsWith('https:') ? publishedJson(name) : name.startsWith('pypi:') ? pythonPackage(name.slice(5)) : npmPackage(name));

async function main() {
  const packages = new Map();
  const found = [], versions = [];
  for (const ref of REFERENCES) {
    for (const name of ref.packages) if (!packages.has(name)) packages.set(name, await load(name));
    const read = ref.packages.map((name) => packages.get(name));
    if (read.includes(null)) {
      console.warn(`references: ${ref.packages[read.indexOf(null)]} unreachable; keeping the committed ${ref.name} and not checking them`);
      continue;
    }
    const model = ref.read(read);
    const changed = ref.write(model, read[0].version);
    console.log(`references: ${ref.name} from ${read[0].name}@${read[0].version}; ${changed.length ? `wrote ${changed.join(', ')}` : 'no change'}`);
    for (const note of ref.notes?.(model) ?? []) console.warn(`references: to do: ${note}`);
    const wrong = ref.problems(model);
    if (wrong.length) versions.push(...read.map((p) => `${p.name}@${p.version}`));
    found.push(...wrong);
  }
  if (!found.length) return;
  throw new Error([
    `The site was not built: ${found.length} ${found.length === 1 ? 'place names' : 'places name'} something the published packages do not have. The site online stays as it was.`,
    `Read from ${[...new Set(versions)].join(', ')}.`,
    '',
    ...found.map((line) => `- ${line}`),
    '',
    'What to do: open each file at its line and do what the line says. If a release removed the name, change the text around it too.',
    'Then commit to a pull request: its Netlify preview runs this check again. Never edit between "generated:" markers; the next build writes that part again.',
  ].join('\n'));
}

main().catch((error) => { console.error(error.message); process.exit(1); });
