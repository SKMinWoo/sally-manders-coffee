import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { eq, lt } from "drizzle-orm";
import { PUBLIC_ID } from "@/lib/ids";
import type { Db } from "@/server/platform/db/client";
import { countOrders, findOrder, insertOrder } from "./repository";
import { orders } from "@/server/platform/db/schema";
import { testDb } from "@/server/platform/db/test-db";
import { ensureDays } from "@/server/simulator";
import { DRILL_LIMITS, RUSH, runDrill } from "./drill";
import { LIMITS, placeVisitorOrder, visitorTicket } from "./place";
import { STEPS } from "./spans";

let db: Db, close: () => Promise<void>;
before(async () => {
  ({ db, close } = await testDb());
  await ensureDays(db, ["2026-11-13"]); // a busy simulated day underneath, tickets 0001 and up
});
after(() => close());

const NOON = new Date("2026-11-13T18:00:00Z"); // noon in Austin
const at = (minutes: number) => new Date(+NOON + minutes * 60_000);
const order = (lines: unknown) => ({ lines });
let visitor = 0;
const fresh = () => `visitor-${++visitor}`; // a different visitor each time, unless a test reuses one

test("a good order goes on the rail, priced from the menu, with a visitor ticket and a real wait", async () => {
  const r = await placeVisitorOrder(db, order([{ itemId: "sixty-eight", qty: 1 }, { itemId: "kolache", qty: 1 }]), { visitorHash: fresh(), now: NOON });
  assert.ok(r.ok);
  assert.match(r.publicId, PUBLIC_ID);
  assert.equal(r.ticket, "A-01");

  const o = (await findOrder(db, r.publicId, NOON))!;
  assert.equal(o.source, "visitor");
  assert.equal(o.subtotalCents, 1025);
  assert.equal(o.taxCents, 85, "the mockup's check: $10.25 + $0.85");
  assert.deepEqual(o.lines.map((l) => [l.itemId, l.qty, l.priceCents]), [["sixty-eight", 1, 625], ["kolache", 1, 400]]);
  const wait = (+o.readyAt - +o.placedAt) / 1000;
  assert.ok(wait >= 80 && wait < 900, `a believable wait, got ${wait}s`);
});

test("the browser can't set a price, a name, or anything else", async () => {
  const cases: [string, unknown][] = [
    ["a price", order([{ itemId: "latte", qty: 1, priceCents: 1 }])],
    ["an extra field", { lines: [{ itemId: "latte", qty: 1 }], total: 1 }],
    ["a sixth latte", order([{ itemId: "latte", qty: 6 }])],
    ["half a latte", order([{ itemId: "latte", qty: 0.5 }])],
    ["no lattes", order([{ itemId: "latte", qty: 0 }])],
    ["an empty check", order([])],
    ["eleven lines", order(Array.from({ length: 11 }, (_, i) => ({ itemId: `item-${i}`, qty: 1 })))],
    ["the same item twice", order([{ itemId: "latte", qty: 1 }, { itemId: "latte", qty: 2 }])],
    ["not an object", "latte please"],
  ];
  for (const [what, input] of cases) {
    const r = await placeVisitorOrder(db, input, { visitorHash: fresh(), now: NOON });
    assert.ok(!r.ok && r.reason === "invalid", `rejects ${what}`);
  }
  const unknown = await placeVisitorOrder(db, order([{ itemId: "flat-white", qty: 1 }]), { visitorHash: fresh(), now: NOON });
  assert.ok(!unknown.ok && unknown.reason === "unknown-item");
});

test("one visitor can place five orders in ten minutes; the sixth is turned away, and ten minutes later it isn't", async () => {
  const me = fresh();
  const latte = order([{ itemId: "latte", qty: 1 }]);
  for (let i = 0; i < LIMITS.perVisitor; i++) assert.ok((await placeVisitorOrder(db, latte, { visitorHash: me, now: at(i) })).ok);
  const sixth = await placeVisitorOrder(db, latte, { visitorHash: me, now: at(5) });
  assert.ok(!sixth.ok && sixth.reason === "slow-down");
  assert.ok((await placeVisitorOrder(db, latte, { visitorHash: fresh(), now: at(5) })).ok, "someone else still can");
  assert.ok((await placeVisitorOrder(db, latte, { visitorHash: me, now: at(10.5) })).ok, "the window moves on");
});

test("visitor tickets count up in their own series and never collide with the simulator's", async () => {
  const day = await db.select({ ticket: orders.ticket, source: orders.source }).from(orders).where(eq(orders.day, "2026-11-13"));
  const visitor = day.filter((o) => o.source === "visitor").map((o) => o.ticket).sort();
  assert.deepEqual(visitor, Array.from({ length: visitor.length }, (_, i) => visitorTicket(i + 1)));
  assert.equal(new Set(day.map((o) => o.ticket)).size, day.length, "every ticket on the day is unique");
  assert.equal(visitorTicket(7), "A-07");
  assert.equal(visitorTicket(123), "A-123");
});

test("two visitors at the same instant both get on the rail, with different tickets", async () => {
  const latte = order([{ itemId: "latte", qty: 1 }]);
  const [a, b] = await Promise.all([
    placeVisitorOrder(db, latte, { visitorHash: fresh(), now: at(20) }),
    placeVisitorOrder(db, latte, { visitorHash: fresh(), now: at(20) }),
  ]);
  assert.ok(a.ok && b.ok);
  assert.notEqual(a.ticket, b.ticket);
});

// Found by the browser tests: the visitor who started a moment later was stored first, and the
// earlier one, counting only orders placed before its own start, took the same ticket three times.
test("a visitor whose order is stored after a later one's still gets the next ticket", async () => {
  const later = await placeVisitorOrder(db, order([{ itemId: "chai", qty: 1 }]), { visitorHash: fresh(), now: at(41) });
  const earlier = await placeVisitorOrder(db, order([{ itemId: "chai", qty: 1 }]), { visitorHash: fresh(), now: at(40) });
  assert.ok(later.ok && earlier.ok, JSON.stringify(earlier));
  assert.equal(Number(earlier.ticket.slice(2)), Number(later.ticket.slice(2)) + 1);
});

test("a burst of eight visitors at once all get on the rail, each with their own ticket", async () => {
  const burst = await Promise.all(
    Array.from({ length: 8 }, (_, i) => placeVisitorOrder(db, order([{ itemId: "drip", qty: 1 }]), { visitorHash: fresh(), now: at(50 + i / 100) })),
  );
  assert.ok(burst.every((r) => r.ok), JSON.stringify(burst.filter((r) => !r.ok)));
  assert.equal(new Set(burst.map((r) => r.ok && r.ticket)).size, 8);
});

test("when the day's rail is full, nobody else gets on it", async () => {
  const full = { ...LIMITS, perDay: 3 }; // the day already has more than 3 visitor orders from the tests above
  const r = await placeVisitorOrder(db, order([{ itemId: "drip", qty: 1 }]), { visitorHash: fresh(), now: at(30), limits: full });
  assert.ok(!r.ok && r.reason === "rail-full");
});

const mine = (visitorHash: string) => db.select({ id: orders.id }).from(orders).where(eq(orders.visitorHash, visitorHash));
const drip = order([{ itemId: "drip", qty: 1 }]);

test("the same check sent twice with its key is one order: at once, and again later", async () => {
  const me = fresh(), requestKey = crypto.randomUUID();
  const both = await Promise.all([0, 1].map(() => placeVisitorOrder(db, drip, { visitorHash: me, now: at(60), requestKey })));
  const later = await placeVisitorOrder(db, drip, { visitorHash: me, now: at(65), requestKey });
  const got = [...both, later].map((r) => (r.ok ? r : assert.fail(r.message)));
  assert.equal(new Set(got.map((r) => r.publicId)).size, 1);
  assert.deepEqual(got.map((r) => r.replayed).sort(), [false, true, true]);
  assert.equal(later.ok && later.rows, 0);
  assert.equal((await mine(me)).length, 1);
});

test("a repeat is answered even at the limit, and a used key on a different check is refused", async () => {
  const me = fresh(), requestKey = crypto.randomUUID();
  assert.ok((await placeVisitorOrder(db, drip, { visitorHash: me, now: at(70), requestKey })).ok);
  for (let i = 1; i < LIMITS.perVisitor; i++) assert.ok((await placeVisitorOrder(db, drip, { visitorHash: me, now: at(70) })).ok);
  const again = await placeVisitorOrder(db, drip, { visitorHash: me, now: at(71), requestKey });
  assert.ok(again.ok && again.replayed);
  const other = await placeVisitorOrder(db, order([{ itemId: "latte", qty: 1 }]), { visitorHash: me, now: at(71), requestKey });
  assert.ok(!other.ok && other.reason === "key-reused");
  const notAKey = await placeVisitorOrder(db, drip, { visitorHash: fresh(), now: at(71), requestKey: "1" });
  assert.ok(!notAKey.ok && notAKey.reason === "invalid");
});

// Counting first and storing after let all twenty through: each saw no orders yet.
test("twenty orders at once from one visitor: five are stored, the rest are told to wait", async () => {
  const me = fresh();
  const rs = await Promise.all(Array.from({ length: 20 }, () => placeVisitorOrder(db, drip, { visitorHash: me, now: at(80) })));
  assert.equal(rs.filter((r) => r.ok).length, LIMITS.perVisitor);
  assert.ok(rs.every((r) => r.ok || r.reason === "slow-down"));
  assert.equal((await mine(me)).length, LIMITS.perVisitor);
});

test("the day's limit holds against a burst too", async () => {
  const day = new Date("2026-12-01T18:00:00Z"), limits = { ...LIMITS, perDay: 3 };
  const rs = await Promise.all(Array.from({ length: 8 }, () => placeVisitorOrder(db, drip, { visitorHash: fresh(), now: day, limits })));
  assert.equal(rs.filter((r) => r.ok).length, 3);
  assert.ok(rs.every((r) => r.ok || r.reason === "rail-full"));
});

test("an order and its lines are stored together or not at all", async () => {
  const me = fresh();
  const o = { publicId: "test-atomic", day: "2026-11-13", ticket: "A-900", placedAt: NOON, readyAt: at(5), subtotalCents: 100, taxCents: 8, visitorHash: me, requestKey: null };
  await assert.rejects(insertOrder(db, o, [{ itemId: "no-such-item", qty: 1, priceCents: 100 }]));
  assert.equal((await mine(me)).length, 0);
});

test("each order reports its own five steps, timed, in the order they ran", async () => {
  const r = await placeVisitorOrder(db, drip, { visitorHash: fresh(), now: at(90) });
  assert.deepEqual(r.spans.map((x) => x.step), [...STEPS]);
  assert.ok(r.spans.every((x) => x.ms >= 0 && x.runs === 1));
  assert.equal(r.ok && r.rows, 2, "one order, one line");
});

test("the drills run the real thing, and none of it reaches the shop's books", async () => {
  const before = await countOrders(db, "2026-11-13", at(600));
  const run = async (kind: "twice" | "rush" | "penny", visitor = "a-drill-visitor-hash") => {
    const r = await runDrill(db, kind, { visitor });
    return "refused" in r ? assert.fail(r.refused) : r;
  };
  const twice = await run("twice");
  assert.deepEqual([twice.stored, twice.allowed, twice.answers.length], [1, 1, 2]);
  const rush = await run("rush");
  assert.equal(rush.stored, LIMITS.perVisitor);
  assert.equal(rush.answers.find((a) => !a.ok)?.times, RUSH - LIMITS.perVisitor);
  const penny = await run("penny");
  assert.deepEqual([penny.stored, penny.answers[0]!.ok], [0, false]);
  assert.match(penny.answers[0]!.what, /priceCents/);
  assert.equal(await countOrders(db, "2026-11-13", at(600)), before);
  const [row] = await db.select({ publicId: orders.publicId }).from(orders).where(lt(orders.day, "2000-01-01")).limit(1);
  assert.equal(await findOrder(db, row!.publicId, at(600)), undefined, "a drill's order has no page");
});

test("the drills have a limit of their own, and are swept ten minutes later", async () => {
  const visitor = "a-busy-drill-visitor", t0 = Date.now();
  for (let i = 0; i < DRILL_LIMITS.perVisitor; i++) assert.ok("stored" in (await runDrill(db, "twice", { visitor, at: t0 })));
  assert.ok("refused" in (await runDrill(db, "twice", { visitor, at: t0 })));
  assert.ok("stored" in (await runDrill(db, "twice", { visitor, at: t0 + DRILL_LIMITS.windowMs + 1 })));
  assert.equal((await db.select({ id: orders.id }).from(orders).where(lt(orders.day, "2000-01-01"))).length, 1);
});
