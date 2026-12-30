import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

// A shallow clone dates every older file to the commit it was cut at. Those files get no date.
const shallowList = git("rev-parse", "--git-path", "shallow");
const cutAt = existsSync(shallowList) ? readFileSync(shallowList, "utf8") : "";

/** The day a page's source last changed. Stamping every page on each deploy makes search engines ignore the field. */
function lastChanged(route) {
  const path = route === "/" ? "/index" : route;
  const file = [`pages${path}.mdx`, `pages${path}/index.mdx`].find((name) =>
    existsSync(name),
  );
  if (!file) return undefined;
  // The home page keeps its text in a component.
  const sources = route === "/" ? [file, "components/LandingPage.tsx"] : [file];
  const [commit, day] = git(
    "log",
    "-1",
    "--format=%H %cs",
    "--",
    ...sources,
  ).split(" ");
  return day && !cutAt.includes(commit) ? day : undefined;
}

/** @type {import('next-sitemap').IConfig} */
const config = {
  siteUrl: process.env.SITE_URL || "https://docs.tangle.tools",
  generateRobotsTxt: true,
  exclude: ["/404", "/500", "/api/*", "*/_meta"],
  outDir: "dist",
  transform: (_config, loc) => ({ loc, lastmod: lastChanged(loc) }),
};

export default config;
