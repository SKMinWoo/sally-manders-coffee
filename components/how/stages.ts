// The site told twice. First as four jobs, in words anyone can follow (JOBS): the board beside the shop
// in the home page's third act, for a reader with a couple of minutes and no software behind them. Then
// as the six layers of the stack (STAGES), for an engineer who opens the code.

import type { ClaimReport, Figure } from "@/server/office";

export type StageKey = "page" | "server" | "data" | "tests" | "release" | "upkeep";

export type JobKey = "pages" | "orders" | "tests" | "running";

/** One of the four jobs. No word here should need explaining. */
export type Job = {
  key: JobKey;
  name: string;
  say: string;
  /** the layer of the code its line opens */
  code: StageKey;
};

export const JOBS: Job[] = [
  {
    key: "pages",
    name: "What you see",
    say: "The menu, the buttons and the little shop, on a phone as well as a computer.",
    code: "page",
  },
  {
    key: "orders",
    name: "Taking orders",
    say: "It adds up your order and saves it. Tap twice by accident and it’s still one order.",
    code: "server",
  },
  {
    key: "tests",
    name: "Testing changes",
    say: "Whenever I change something, a computer places orders, checks the sums and looks over the pages.",
    code: "tests",
  },
  {
    key: "running",
    name: "Keeping it running",
    say: "Each morning it gets its next day ready. Each week it’s offered software updates, tested like any other change.",
    code: "upkeep",
  },
];

export type Stage = {
  key: StageKey;
  name: string;
  tech: string;
  /** the layer's part in "the same check twice is one order" */
  title: string;
  say: string;
  /** the résumé claim whose drawing (components/office/ExhibitVisual) stands under the code */
  claim: string | null;
};

export const STAGES: Stage[] = [
  {
    key: "page",
    name: "Front end",
    tech: "Next.js, React, TypeScript",
    title: "The page gives each check its own key",
    say: "Tap the button twice and the browser sends the same key twice, so everything after this can tell a repeat from a new order.",
    claim: null,
  },
  {
    key: "server",
    name: "Server and API",
    tech: "Node, server actions, REST",
    title: "The server looks for the key before it writes",
    say: "If this key already placed an order, the visitor gets that order back. If two arrive together, the slower one is refused below and reads again.",
    claim: "re-architecture",
  },
  {
    key: "data",
    name: "Database",
    tech: "Postgres, Drizzle",
    title: "The database has the last word",
    say: "Two requests in the same instant can both pass a check in code. They can’t both pass a unique constraint, so the rule holds here whatever the code above it does.",
    claim: "full-stack",
  },
  {
    key: "tests",
    name: "Testing",
    tech: "node:test, Playwright",
    title: "A test sends it twice, on every change",
    say: "Twice at once, then again five minutes later, against a real Postgres (PGlite). One order has to come out. Browser tests cover the pages on a desktop and a phone.",
    claim: "ui-tests",
  },
  {
    key: "release",
    name: "Release",
    tech: "GitHub Actions, Vercel",
    title: "Every change runs the same gates",
    say: "Packages, types, lint, tests, build and screenshots, on each pull request and again on main, which is what Vercel puts live.",
    claim: "quality-gates",
  },
  {
    key: "upkeep",
    name: "Upkeep",
    tech: "Health check, cron, Dependabot",
    title: "Then it has to stay up",
    say: "The health check says whether tomorrow’s data is written yet. Jobs run each morning, and Dependabot proposes package updates each week, which go through the same gates.",
    claim: "devsecops",
  },
];

/** A stage's figure as a sentence, and the measurement behind it. */
export type StageFigure = { long: string; from: Figure };

const n = (x: number) => x.toLocaleString("en-US");

const finder = (claims: ClaimReport[]) => (claim: string, label: string) =>
  claims.find((c) => c.id === claim)?.figures.find((f) => f.label.startsWith(label));

/**
 * The jobs' figures, said so that nobody has to know the trade. The same rule as the stages': one that
 * hasn't been measured is left out, and a failure is said. `running` has none here: the visitor's own
 * browser asks for it (Ping).
 */
export function jobFigures(claims: ClaimReport[]): Partial<Record<JobKey, string>> {
  const find = finder(claims);
  const out: Partial<Record<JobKey, string>> = {};

  const screens = find("quality-gates", "Screenshot baselines matched");
  if (screens) out.pages = `${screens.display} pictures match`;

  const orders = find("full-stack", "Orders served");
  if (orders) out.orders = `${orders.display} orders`;

  const unit = find("ui-tests", "Unit, repository and API tests"), ui = find("ui-tests", "Browser tests"), runs = find("ui-tests", "Runs on");
  if (unit && ui) out.tests = `${n(unit.value + ui.value)} tests${[unit, runs].some((f) => f && /fail/.test(f.display)) ? ", some failing" : " pass"}`;
  return out;
}

/**
 * Each stage's figure, from the back office's report. A figure CI hasn't posted yet is left out and
 * its stage shows none, and one that went badly is said as it is: nothing here has a rosy default.
 */
export function stageFigures(claims: ClaimReport[]): Partial<Record<StageKey, StageFigure>> {
  const find = finder(claims);
  const out: Partial<Record<StageKey, StageFigure>> = {};

  const screens = find("quality-gates", "Screenshot baselines matched");
  if (screens) out.page = { long: `${screens.display} full-page screenshots match the approved ones, on a desktop and a phone`, from: screens };

  const modules = find("re-architecture", "Domain modules"), breaches = find("re-architecture", "Boundary breaches");
  if (modules && breaches) {
    const b = `${breaches.display} ${breaches.value === 1 ? "breach" : "breaches"}`;
    out.server = { long: `${modules.display} modules, each behind its own entry point, with ${b} of the boundaries between them`, from: modules };
  }

  const orders = find("full-stack", "Orders served"), visitors = find("full-stack", "Placed by visitors");
  if (orders) {
    out.data = {
      long: `${orders.display} orders to date${visitors ? `: ${visitors.display} placed by visitors, the rest by the simulator` : ""}`,
      from: orders,
    };
  }

  const unit = find("ui-tests", "Unit, repository and API tests"), ui = find("ui-tests", "Browser tests"), runs = find("ui-tests", "Runs on");
  if (unit && ui) {
    out.tests = {
      long: `Unit and API tests: ${unit.display}. Browser tests: ${ui.display}${runs ? `, run on desktop and phone (${runs.display})` : ""}`,
      from: unit,
    };
  }

  const gate = find("quality-gates", "The release gate"), took = find("quality-gates", "Checkout to verdict");
  if (gate) {
    const open = /^open: (.+) gates passed$/.exec(gate.display);
    out.release = {
      long: `Last main: ${open ? `${open[1]} gates passed` : gate.display}${took ? `, ${took.display} from checkout to verdict` : ""}`,
      from: gate,
    };
  }

  const holes = find("devsecops", "Known holes in shipped packages");
  if (holes) out.upkeep = { long: `${holes.display} known security holes in the packages this site ships`, from: holes };
  return out;
}
