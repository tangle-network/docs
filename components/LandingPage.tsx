import SectionLink from "./SectionLink";

const startingPoints = [
  {
    name: "Sandbox",
    description: "Run a command in Linux from TypeScript, Python or the CLI.",
    action: "Start a sandbox",
    href: "/sandbox/quickstart",
  },
  {
    name: "Cloud agents",
    description: "Give Claude Code a review profile and share its live terminal.",
    action: "Run a review",
    href: "/sandbox/cloud-agents-profiles",
  },
  {
    name: "Router",
    description: "Use the OpenAI SDK to extract an order ID and check the charge.",
    action: "Send a request",
    href: "/gateway/getting-started",
  },
  {
    name: "Billing",
    description: "Limit one sandbox or set a budget for every run on a key.",
    action: "Cap spending",
    href: "/sandbox/cost",
  },
  {
    name: "Intelligence",
    description: "Follow an agent’s tool calls to find where a run went wrong.",
    action: "Inspect a trace",
    href: "https://intelligence.tangle.tools/",
  },
];

const link = "text-blue-700 underline underline-offset-4 dark:text-blue-300";

const LandingPage = () => (
  <main className="mx-auto max-w-5xl px-5 pb-20 pt-10 sm:px-8 sm:pt-16">
    <h1
      id="page-title"
      className="max-w-3xl text-4xl font-normal leading-tight text-gray-900 dark:text-white sm:text-5xl"
    >
      Build and run AI agents on Tangle
    </h1>
    <section className="mt-8" aria-label="Quickstarts" id="start-here">
      <ul className="mt-4 divide-y divide-gray-200 border-y border-gray-200 dark:divide-gray-800 dark:border-gray-800">
        {startingPoints.map((point) => (
          <li key={point.name}>
            <a
              href={point.href}
              className="group grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-5 text-gray-900 dark:text-white sm:grid-cols-[9rem_1fr_auto] sm:gap-x-6"
            >
              <span className="text-lg font-semibold">{point.name}</span>
              <span className="col-span-2 row-start-2 text-gray-700 dark:text-gray-300 sm:col-span-1 sm:row-auto">
                {point.description}
              </span>
              <span className="col-start-2 row-start-1 text-right text-sm font-medium text-blue-700 underline-offset-4 group-hover:underline dark:text-blue-300 sm:col-auto sm:row-auto">
                {point.action} <span aria-hidden="true">→</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-3xl text-gray-700 dark:text-gray-300">
        Sandbox and Router use prepaid credit. Manage your{" "}
        <a href="/platform" className={link}>
          keys and balance
        </a>{" "}
        in one account.
      </p>
    </section>

    <section className="mt-10 max-w-3xl" aria-labelledby="what-can-you-do">
      <h2
        id="what-can-you-do"
        className="text-2xl font-semibold text-gray-900 dark:text-white"
      >
        Bring an existing project
        <SectionLink id="what-can-you-do" />
      </h2>
      <ul className="mt-4 space-y-4 text-gray-700 dark:text-gray-300">
        <li>
          Moving a sandbox? See how to switch from{" "}
          <a
            href="/sandbox/migrate-e2b#the-same-program-on-tangle"
            className={link}
          >
            E2B
          </a>{" "}
          or{" "}
          <a
            href="/sandbox/migrate-daytona#the-same-program-on-tangle"
            className={link}
          >
            Daytona
          </a>
          .
        </li>
        <li>
          <a href="/sandbox/cloud-agents" className={link}>
            Run a coding agent
          </a>{" "}
          such as Claude Code or Codex in a sandbox.
        </li>
        <li>
          <a
            href="/sandbox/snapshots#branch-a-running-sandbox"
            className={link}
          >
            Try two changes in parallel
          </a>{" "}
          by giving each agent a copy of the same workspace.
        </li>
        <li>
          <a href="/gateway/migrate-openai" className={link}>
            Connect an OpenAI client
          </a>{" "}
          to Router with a new key, base URL and model ID.
        </li>
      </ul>
    </section>
  </main>
);

export default LandingPage;
