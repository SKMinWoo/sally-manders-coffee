import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import type { Sent } from "./actions";
import { PARTS, TAKING, tookOf } from "@/components/journey/parts";
import cutaway from "@/components/front/cutaway.json";

const sent: Sent = {
  ok: true, publicId: "abcdefghjk", ticket: "A-07", placedAt: 0, readyAt: 114_000, items: 1, what: "1 Latte", subtotalCents: 525,
  spans: [["check", 1], ["price", 2], ["quote", 3], ["ticket", 4], ["store", 5]].map(([step, ms]) => ({ step, ms })) as unknown as Sent["spans"],
  dayOrders: 1229, guests: 1, ms: { guests: 6, books: 7 },
};
const part = (key: string) => PARTS.find((p) => p.key === key)!;

test("every part of the journey links to code that exists, and is lit where its number stands", () => {
  const css = readFileSync("components/journey/journey.module.css", "utf8");
  const [w, h] = cutaway.size as [number, number];
  assert.equal(PARTS[TAKING - 1]!.key, "storeroom");
  PARTS.forEach((p, i) => {
    assert.ok(existsSync(p.code), p.code);
    const [, x, y] = css.match(new RegExp(`var\\(--l${i}\\)[^\\n]* at ([\\d.]+)% ([\\d.]+)%`))!;
    assert.ok(Math.abs(+x! - (100 * p.at[0]) / w) < 0.2 && Math.abs(+y! - (100 * p.at[1]) / h) < 0.2, `${p.key}'s light is at ${x}% ${y}%`);
  });
});

test("the parts are told without the trade's own words", () => {
  const told = PARTS.map((p) => `${p.name} ${p.job} ${p.answer(sent)} ${p.tag(sent)}`).join(" ");
  assert.doesNotMatch(told, /\b(API|CI|server|database|Postgres|modules?|\w*services?|deploy\w*|front end|stack|repo\w*|quer(y|ies))\b/i);
});

test("each answer is this order's own, and the time is only what was timed", () => {
  assert.equal(part("rail").answer(sent), "Ticket A-07, ready in 1m 54s");
  assert.equal(part("books").answer(sent), "Today: 1,228 orders, now 1,229");
  assert.equal(part("dining").answer(sent), "Just you, for now");
  assert.match(part("dining").answer({ ...sent, guests: 2 }), /^You and 1 other in/);
  assert.equal(part("barista").ms(sent), null, "the drink is pretend, so nothing was timed");
  assert.equal(tookOf(sent), "0.03 seconds"); // 1+2+3+4+5+6+7 = 28 ms
  assert.match(tookOf({ ...sent, spans: [], ms: { guests: 1, books: 1 } }), /under a hundredth/);
});
