// The drills: a visitor tries to break ordering, and the page shows what happened. Each one calls
// placeVisitorOrder, the function every order goes through, against the same tables, so what holds
// here is what holds at the till. Two things keep them off the shop's books: each run is dated to a
// random day decades before the shop opened, which gives it its own tickets and its own daily limit,
// and placedBy() leaves those days out of every figure. The rows are swept ten minutes later.

import { and, count, eq, gte, like, lt, sql } from "drizzle-orm";
import type { Db } from "@/server/platform/db/client";
import { orders } from "@/server/platform/db/schema";
import { LIMITS, placeVisitorOrder, type PlaceResult } from "./place";
import { OPENED } from "./repository";

export const DRILLS = ["twice", "rush", "penny"] as const;
export type DrillKind = (typeof DRILLS)[number];

export const DRILL_LIMITS = {
  /** runs one visitor can make in `windowMs`: each is a few dozen queries on a free database */
  perVisitor: 8,
  /** orders all the drills may have on the books at once */
  orders: 1_000,
  windowMs: 10 * 60_000,
};
/** How many orders the rush sends at the same moment. */
export const RUSH = 20;

export interface DrillReport {
  kind: DrillKind;
  /** what was sent, as it was sent, and how many times at once */
  sent: unknown;
  times: number;
  /** what came back, alike answers together, what was stored first */
  answers: { ok: boolean; what: string; times: number }[];
  /** orders in Postgres afterwards, counted by a query rather than from the answers */
  stored: number;
  /** the most that may be stored if the rule holds; more, and the drill got through */
  allowed: number;
  ms: number;
}

const ALLOWED: Record<DrillKind, number> = { twice: 1, rush: LIMITS.perVisitor, penny: 0 };

const TAG = "drill-";
/** drill-<when, 13 digits>-<who, 16>-<which>: what the sweep and the limit read back out. */
const tagOf = (visitor: string, at: number) => `${TAG}${String(at).padStart(13, "0")}-${visitor.slice(0, 16)}-${crypto.randomUUID().slice(0, 8)}`;
const isDrill = and(eq(orders.source, "visitor"), lt(orders.day, OPENED), like(orders.visitorHash, `${TAG}%`));
const since = (at: number) => String(at - DRILL_LIMITS.windowMs).padStart(13, "0");
const taggedAt = sql`substring(${orders.visitorHash} from 7 for 13)`;

/** Noon in Austin on a random day from 1970 to 1999. */
function drillDay(): Date {
  const day = 2 + Math.floor(Math.random() * 10_900);
  return new Date(day * 86_400_000 + 18 * 3_600_000);
}

const answerOf = (r: PlaceResult): { ok: boolean; what: string } =>
  !r.ok ? { ok: false, what: r.message } : { ok: true, what: r.replayed ? `Ticket ${r.ticket} again: already placed, nothing new stored` : `Ticket ${r.ticket}, stored` };

export async function runDrill(db: Db, kind: DrillKind, { visitor, at = Date.now() }: { visitor: string; at?: number }): Promise<DrillReport | { refused: string }> {
  await db.delete(orders).where(and(isDrill, lt(taggedAt, since(at))));
  const [[mine], [all]] = await Promise.all([
    db
      .select({ n: sql<number>`count(distinct ${orders.visitorHash})::int` })
      .from(orders)
      .where(and(isDrill, gte(taggedAt, since(at)), eq(sql`substring(${orders.visitorHash} from 21 for 16)`, visitor.slice(0, 16)))),
    db.select({ n: count() }).from(orders).where(isDrill),
  ]);
  if ((mine?.n ?? 0) >= DRILL_LIMITS.perVisitor || (all?.n ?? 0) >= DRILL_LIMITS.orders)
    return { refused: "That's enough breaking for now: the drills have a limit of their own. Try again in ten minutes." };

  const visitorHash = tagOf(visitor, at);
  const now = drillDay();
  const latte = { lines: [{ itemId: "latte", qty: 1 }] };
  const key = crypto.randomUUID();
  const sent = kind === "twice" ? { requestKey: key, ...latte } : kind === "penny" ? { lines: [{ itemId: "latte", qty: 1, priceCents: 1 }] } : latte;
  const times = kind === "rush" ? RUSH : kind === "twice" ? 2 : 1;

  const from = performance.now();
  const results = await Promise.all(
    Array.from({ length: times }, () =>
      placeVisitorOrder(db, kind === "penny" ? sent : latte, { visitorHash, now, requestKey: kind === "twice" ? key : crypto.randomUUID() }),
    ),
  );
  const ms = performance.now() - from;

  const [row] = await db.select({ n: count() }).from(orders).where(and(isDrill, eq(orders.visitorHash, visitorHash)));
  const answers: DrillReport["answers"] = [];
  for (const a of results.map(answerOf)) {
    const same = answers.find((x) => x.what === a.what);
    if (same) same.times++;
    else answers.push({ ...a, times: 1 });
  }
  answers.sort((a, b) => Number(b.ok) - Number(a.ok) || a.what.localeCompare(b.what));
  return { kind, sent, times, answers, stored: row?.n ?? 0, allowed: ALLOWED[kind], ms };
}
