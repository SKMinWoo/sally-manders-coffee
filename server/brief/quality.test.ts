// The evals that run on every change. They call no model: they grade the 24 mornings the live shop
// asked one, recorded in evals/brief/mornings.json (the README beside it says how, and what they can't show).
// `npm run eval:brief -- --ask` puts the same days to a model again.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MENU } from "@/server/menu";
import { CHECKS, flaws, guard, template, type BriefFigure, type Check } from ".";
import mornings from "@/evals/brief/mornings.json";

type Morning = { day: string; draft?: string; flaws?: Check[]; refused?: string; figures: Record<string, string> };
const MORNINGS = mornings as unknown as Morning[];
const ITEMS = MENU.map((m) => m.name);
const figuresOf = (m: Morning): BriefFigure[] => Object.entries(m.figures).map(([key, display]) => ({ key, display, label: key, source: "" }));
const keysOf = (m: Morning) => new Set(Object.keys(m.figures));

test("the guard still keeps every real draft it kept in production: being stricter costs no honest brief", () => {
  const kept = MORNINGS.filter((m) => m.draft);
  assert.equal(kept.length, 21);
  for (const m of kept) assert.deepEqual(guard(m.draft!, keysOf(m)), { ok: true, body: m.draft }, m.day);
});

test("the quality checks agree with the hand labels on every real draft", () => {
  for (const m of MORNINGS.filter((x) => x.draft)) assert.deepEqual(flaws(m.draft!, figuresOf(m), ITEMS), m.flaws, m.day);
});

test("the recorded scorecard, as evals/brief/README.md states it", () => {
  const drafts = MORNINGS.filter((m) => m.draft);
  const count = (c: Check) => drafts.filter((m) => m.flaws!.includes(c)).length;
  assert.deepEqual(
    { asked: MORNINGS.length, refused: MORNINGS.filter((m) => m.refused).length, clean: drafts.filter((m) => !m.flaws!.length).length },
    { asked: 24, refused: 3, clean: 7 },
  );
  assert.deepEqual(Object.fromEntries((Object.keys(CHECKS) as Check[]).map((c) => [c, count(c)])), {
    direction: 6, weekdayTwice: 8, wrongItem: 0, wrongScope: 1, unsupported: 5, noTotal: 1, shape: 0,
  });
});

test("the template passes the guard and every quality check on all 24 days", () => {
  for (const m of MORNINGS) {
    const t = template(figuresOf(m));
    assert.ok(guard(t, keysOf(m)).ok, m.day);
    assert.deepEqual(flaws(t, figuresOf(m), ITEMS), [], m.day);
  }
});

test("each check catches its fault, and leaves the honest way of saying it alone", () => {
  const day = figuresOf(MORNINGS[0]!); // a latte day, takings up 11%
  const ok = "{weekday} brought {orders} orders. ";
  const cases: [Check, string, string][] = [
    ["direction", "Takings saw a drop of {takingsChange}.", "Takings were {takingsChange} on the week before."],
    ["weekdayTwice", "That was {date}, a {weekday}.", "That was {date}."],
    ["wrongItem", "Chai lattes sold most.", "Lattes sold most, {topItemSold} of them."],
    ["wrongScope", "We sold {topItemSold} at {busiestHour}.", "We sold {topItemSold}, and {busiestHour} was the rush."],
    ["unsupported", "The rain kept people in.", "The typical wait was {typicalWait}."],
  ];
  for (const [check, bad, good] of cases) {
    assert.deepEqual(flaws(ok + bad, day, ITEMS), [check], bad);
    assert.deepEqual(flaws(ok + good, day, ITEMS), [], good);
  }
  assert.deepEqual(flaws("{weekday} was busy. {topItem} sold most.", day, ITEMS), ["noTotal"]);
  assert.deepEqual(flaws("Good morning, team. {orders} orders came in.", day, ITEMS), ["shape"]);
  assert.deepEqual(flaws("{orders} orders, at {averageCheck} each.", day, ITEMS), ["shape"], "one sentence, whatever the full stop in the average check says");
});
