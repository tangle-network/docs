import limits from "../data/sandbox-limits.json";

type Name = keyof typeof limits.values;

/** A Sandbox limit as the published SDK states it; scripts/sandbox-limits.mjs refreshes the data on every build. */
export function SandboxLimit({ name }: { name: Name }) {
  const limit = limits.values[name];
  if (!limit) throw new Error(`Unknown Sandbox limit ${name}`);
  return <>{limit.text}</>;
}

// "name@version" would read as an email address to the CDN's address obfuscation, which hides it from HTML readers.
export const sandboxLimitsSource = `${limits.package} version ${limits.version}`;
