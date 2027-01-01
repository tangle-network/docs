import {
  Gauge,
  MonitorPlay,
  Route,
  ScanSearch,
  SquareTerminal,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import CodeDisplay from "./CodeDisplay";
import SectionLink from "./SectionLink";

// The quickstart's first program, as /sandbox/quickstart runs it (sandbox-proof: run there).
const firstSandbox = [
  {
    language: "typescript",
    title: "TypeScript",
    code: `// npm install @tangle-network/sandbox tsx
// npx tsx run-code.mts
import { Sandbox } from "@tangle-network/sandbox";

const client = new Sandbox(); // reads TANGLE_API_KEY

// 10 cents at most
const box = await client.create({ maxSpendUsd: 0.1 });
try {
  const result = await box.exec(
    "python3 -c 'print(sum(range(1_000_000)))'",
  );
  console.log(result.exitCode, result.stdout);
  // 0 499999500000
} finally {
  await box.delete();
}`,
  },
  {
    language: "python",
    title: "Python",
    code: `# pip install tangle-sandbox
# python3 run_code.py
from tangle_sandbox import Sandbox

with Sandbox() as client:  # reads TANGLE_API_KEY
    # 10 cents at most
    box = client.create(name="hello", max_spend_usd=0.1)
    try:
        result = box.exec(
            "python3 -c 'print(sum(range(1_000_000)))'"
        )
        print(result.exit_code, result.stdout)
        # 0 499999500000
    finally:
        box.delete()`,
  },
] as const;

type Task = {
  icon: LucideIcon;
  title: string;
  description: string;
  href: string;
};

const tasks: Task[] = [
  {
    icon: SquareTerminal,
    title: "Your first sandbox",
    description:
      "Create a Linux computer, run code in it and delete it, from TypeScript, Python or the CLI.",
    href: "/sandbox/quickstart",
  },
  {
    icon: Wrench,
    title: "Fix a failing test",
    description:
      "An agent works on your repository until the tests pass, and you get the change as a patch.",
    href: "/sandbox/loop",
  },
  {
    icon: MonitorPlay,
    title: "Claude Code and Codex in the cloud",
    description:
      "Give a coding agent a repository and a task, on your own Claude or ChatGPT plan or on Router.",
    href: "/sandbox/cloud-agents",
  },
  {
    icon: ScanSearch,
    title: "Watch an agent work",
    description:
      "Open the agent's own terminal in your browser, live, and type to take over.",
    href: "/sandbox/interactive",
  },
  {
    icon: Route,
    title: "Any model from the OpenAI SDK",
    description:
      "Point your OpenAI client at Router with one base URL and one key. Keep the rest of your code.",
    href: "/gateway/getting-started",
  },
  {
    icon: Gauge,
    title: "Cap what you spend",
    description:
      "Billing by the second, a dollar cap per sandbox and a budget per key.",
    href: "/sandbox/cost",
  },
];

const button =
  "inline-flex h-11 items-center justify-center rounded-lg px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

const TextLink = ({ href, children }: { href: string; children: string }) => (
  <a
    href={href}
    className="text-indigo-700 underline underline-offset-2 hover:text-indigo-500 dark:text-indigo-300"
  >
    {children}
  </a>
);

const LandingPage = () => (
  <main className="mx-auto max-w-6xl px-4 pb-24 pt-12 sm:px-8 sm:pt-20">
    <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div>
        <h1
          id="page-title"
          className="text-4xl font-semibold leading-tight tracking-tight text-gray-900 dark:text-white sm:text-5xl"
        >
          Build and run AI agents on Tangle
          <SectionLink id="page-title" />
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-gray-700 dark:text-gray-300">
          Give each agent a computer, connect it to any model and see what it
          did. One API key pays for sandboxes and model calls.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a
            href="/sandbox/quickstart"
            className={`${button} bg-indigo-600 text-white hover:bg-indigo-500`}
          >
            Run your first sandbox
          </a>
          <a
            href="https://id.tangle.tools/app/keys/new?for=sandbox"
            className={`${button} border border-gray-300 text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:text-white dark:hover:bg-gray-800`}
          >
            Get an API key
          </a>
        </div>
      </div>
      <div className="min-w-0 [&>div]:my-0 [&>div]:shadow-sm">
        <CodeDisplay examples={firstSandbox} />
      </div>
    </div>

    <section className="mt-20" aria-labelledby="start-here">
      <h2
        id="start-here"
        className="text-2xl font-semibold text-gray-900 dark:text-white"
      >
        Start here
        <SectionLink id="start-here" />
      </h2>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tasks.map(({ icon: Icon, title, description, href }) => (
          <li key={href} className="flex">
            <a
              href={href}
              className="group flex w-full flex-col rounded-xl border border-gray-200 bg-white p-6 transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-indigo-500/60"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="mt-4 text-base font-semibold text-gray-900 group-hover:text-indigo-700 dark:text-white dark:group-hover:text-indigo-300">
                {title}
              </span>
              <span className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                {description}
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-gray-700 dark:text-gray-300">
        More to copy: <TextLink href="/sandbox/examples">all examples</TextLink>.
        Moving a project? Start from{" "}
        <TextLink href="/sandbox/migrate-e2b">E2B</TextLink>,{" "}
        <TextLink href="/sandbox/migrate-daytona">Daytona</TextLink> or{" "}
        <TextLink href="/sandbox/migrate-modal">Modal</TextLink>.
      </p>
    </section>
  </main>
);

export default LandingPage;
