import limits from "../data/sandbox-limits.json";

type Name = keyof typeof limits.values;

/** A Sandbox limit as the published SDK states it; scripts/sandbox-limits.mjs refreshes the data on every build. */
export function SandboxLimit({ name }: { name: Name }) {
  const limit = limits.values[name];
  if (!limit) throw new Error(`Unknown Sandbox limit ${name}`);
  return <>{limit.text}</>;
}

export const sandboxLimitsSource = `${limits.package}@${limits.version}`;
