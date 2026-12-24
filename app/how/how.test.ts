import { test } from "node:test";
import assert from "node:assert/strict";
import snippets from "@/components/how/snippets.json";
import { JOBS, jobFigures, STAGES, stageFigures } from "@/components/how/stages";
import { build } from "@/scripts/snippets.mjs";
import testFacts from "@/scripts/ci/test-facts.mjs";
import type { ClaimReport } from "@/server/office";

test("the code the home page shows is the code that runs (npm run snippets)", () => {
  assert.deepEqual(snippets, build(), "components/how/snippets.json is stale: run `npm run snippets`");
  assert.deepEqual(Object.keys(snippets), STAGES.map((x) => x.key));
});

/** The back office's report, as far as the stack reads it: claims with labelled figures. */
const report = (claims: Record<string, [string, number, string][]>) =>
  Object.entries(claims).map(([id, figures]) => ({
    id,
    figures: figures.map(([label, value, display]) => ({ label, value, display, source: "ci", measuredAt: "2026-12-24T00:00:00Z", runUrl: null, sha: null })),
  })) as unknown as ClaimReport[];

test("a job or a layer with nothing measured shows no figure", () => {
  assert.deepEqual(stageFigures(report({})), {});
  assert.deepEqual(jobFigures(report({})), {});
});

test("each figure says what its measurement says, failures included", () => {
  const good = report({
    "ui-tests": [["Browser tests here", 66, "66"], ["Runs on desktop and phone", 129, "129 passed"], ["Unit, repository and API tests", 137, "137"]],
    "quality-gates": [["The release gate, last main", 8, "open: 8 of 8 gates passed"], ["Checkout to verdict", 223000, "3 min 43 s"]],
    "full-stack": [["Orders served, to date", 20577, "20,577"], ["Placed by visitors", 11, "11"]],
  });
  assert.equal(jobFigures(good).tests, "203 tests pass");
  assert.match(stageFigures(good).release!.long, /8 of 8 gates passed, 3 min 43 s/);

  const bad = report({
    "ui-tests": [["Browser tests here", 66, "66"], ["Runs on desktop and phone", 128, "128 passed, 1 failed"], ["Unit, repository and API tests", 137, "137"]],
    "quality-gates": [["The release gate, last main", 7, "held by lint"]],
    "full-stack": [["Orders served, to date", 30, "30"], ["Placed by visitors", 0, "0"]],
  });
  assert.equal(jobFigures(bad).tests, "203 tests, some failing");
  assert.match(stageFigures(bad).release!.long, /held by lint/);
});

test("the four jobs are told without the trade's own words", () => {
  const told = [...JOBS.map((j) => `${j.name} ${j.say}`), ...Object.values(jobFigures(report({
    "ui-tests": [["Browser tests here", 66, "66"], ["Unit, repository and API tests", 137, "137"]],
    "quality-gates": [["Screenshot baselines matched", 14, "14 of 14"]],
    "full-stack": [["Orders served, to date", 30, "30"]],
  })))].join(" ");
  assert.doesNotMatch(told, /\b(API|CI|server|database|Postgres|modules?|gates?|baselines?|deploy\w*|front end|stack|repo\w*)\b/i);
});

test("CI's count of the tests: a todo that fails is work to do, not a failure", async () => {
  const events = [
    { type: "test:pass", data: { details: {} } },
    { type: "test:fail", data: { details: {}, todo: "Alex" } },
    { type: "test:fail", data: { details: {} } },
    { type: "test:pass", data: { details: { type: "suite" } } },
    { type: "test:summary", data: { duration_ms: 12.4 } },
  ];
  let out = "";
  for await (const chunk of testFacts(events)) out += chunk;
  assert.deepEqual(JSON.parse(out), { passed: 1, failed: 1, skipped: 1, durationMs: 12 });
});
