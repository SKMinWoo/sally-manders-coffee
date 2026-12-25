// A visitor's order-ahead: validated, priced from the database (never from the browser), rate
// limited, given the next ticket in the visitor series, and timed by the same wait model as the
// simulated orders, at the load the bar is under right now.

import { z } from "zod";
import { randomPublicId } from "@/lib/ids";
import { taxCents } from "@/lib/money";
import { shopToday } from "@/lib/time";
import type { Db } from "@/server/platform/db/client";
import { listMenu } from "@/server/menu";
import { findStored, insertOrder, readRail } from "./repository";
import { stopwatch, type Span } from "./spans";
import { expectedWait, loadNow } from "./wait";

export const MAX_LINES = 10;
export const MAX_QTY = 5;

/** What the browser may send: item ids and quantities, nothing else. Prices and names come from the database. */
export const OrderInput = z
  .strictObject({
    lines: z
      .array(z.strictObject({ itemId: z.string().min(1).max(40), qty: z.int().min(1).max(MAX_QTY) }))
      .min(1, "The check is empty.")
      .max(MAX_LINES, `At most ${MAX_LINES} different items on one check.`),
  })
  .refine((o) => new Set(o.lines.map((l) => l.itemId)).size === o.lines.length, "Each item goes on the check once, with its quantity.");
export type OrderInput = z.infer<typeof OrderInput>;

/** A check's request key: a UUID the browser makes. */
export const RequestKey = z.uuid();

/** How many visitors at the very same instant can each lose the next ticket before one is asked to try again. */
const TICKET_TRIES = 12;

export const LIMITS = {
  /** orders one visitor can place in `windowMs` */
  perVisitor: 5,
  windowMs: 10 * 60_000,
  /** visitor orders the whole shop takes in one Austin day, which also keeps the free database tier safe */
  perDay: 300,
};

/** Everything the server did for one order, timed as it ran, in the order it ran. */
export type Placed = {
  ok: true; publicId: string; ticket: string; placedAt: Date; readyAt: Date; items: number;
  /** this request key had already placed the order: nothing new was stored */
  replayed: boolean;
  /** rows this request wrote: the order and its lines, or none */
  rows: number;
};
export type Refused = { ok: false; reason: "invalid" | "unknown-item" | "slow-down" | "rail-full" | "key-reused" | "busy"; message: string };
export type PlaceResult = (Placed | Refused) & { spans: Span[] };

/** Visitor tickets run their own daily series, A-01, A-02, …, so they never collide with the simulator's 0001, 0002, …. */
export function visitorTicket(n: number): string {
  return `A-${String(n).padStart(2, "0")}`;
}

const isUniqueViolation = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
};

export async function placeVisitorOrder(
  db: Db,
  raw: unknown,
  { visitorHash, now = new Date(), limits = LIMITS, requestKey = null }: { visitorHash: string; now?: Date; limits?: typeof LIMITS; requestKey?: string | null },
): Promise<PlaceResult> {
  const { time, spans } = stopwatch();
  const refuse = (reason: Refused["reason"], message: string): PlaceResult => ({ ok: false, reason, message, spans });

  const parsed = await time("check", () => (requestKey !== null && !RequestKey.safeParse(requestKey).success ? null : OrderInput.safeParse(raw)));
  if (!parsed?.success) return refuse("invalid", parsed?.error.issues[0]?.message ?? "That order can't go on the rail.");

  const menu = new Map((await time("price", () => listMenu(db))).map((m) => [m.id, m]));
  const lines = parsed.data.lines.map((l) => ({ ...l, item: menu.get(l.itemId) }));
  if (lines.some((l) => !l.item)) return refuse("unknown-item", "Something on that check isn't on today's board.");

  const day = shopToday(now);
  const subtotal = lines.reduce((s, l) => s + l.qty * l.item!.priceCents, 0);
  const items = lines.reduce((s, l) => s + l.qty, 0);
  const { load, pace } = await time("quote", () => loadNow(db, now));
  const readyAt = new Date(+now + 1000 * expectedWait(items, load, pace));
  const rows = lines.map((l) => ({ itemId: l.itemId, qty: l.qty, priceCents: l.item!.priceCents }));

  // The ticket is the lock. Visitors ordering at once read the same newest ticket and reach for the
  // same next one; the unique (day, ticket) constraint lets one have it and the rest read again. So
  // the limits, read with the ticket (readRail), hold however many requests arrive together. The same
  // key twice at once ends the same way: the second insert is refused, and the read after it finds the first.
  for (let attempt = 1; attempt <= TICKET_TRIES; attempt++) {
    const rail = await time("ticket", () => readRail(db, day, visitorHash, new Date(+now - limits.windowMs), requestKey));
    if (rail.already) return { ...(await replay(db, rail.already, rows)), spans };
    if (rail.mine >= limits.perVisitor) return refuse("slow-down", "That's a lot of coffee. Give the bar ten minutes to catch up.");
    if (rail.lastTicket >= limits.perDay) return refuse("rail-full", "The order-ahead rail is full for today. It clears at midnight, Austin time.");

    const publicId = randomPublicId();
    const ticket = visitorTicket(rail.lastTicket + 1);
    const stored = await time("store", async () => {
      try {
        await insertOrder(db, { publicId, day, ticket, placedAt: now, readyAt, subtotalCents: subtotal, taxCents: taxCents(subtotal), visitorHash, requestKey }, rows);
        return true;
      } catch (err) {
        if (isUniqueViolation(err)) return false;
        throw err;
      }
    });
    if (stored) return { ok: true, publicId, ticket, placedAt: now, readyAt, items, replayed: false, rows: 1 + rows.length, spans };
  }
  return refuse("busy", "Too many people reached for the next ticket at once. Try again in a moment.");
}

/** The order a request key already placed, if this is the same check; the same key on another check is refused. */
async function replay(db: Db, publicId: string, rows: { itemId: string; qty: number }[]): Promise<Placed | Refused> {
  const o = await findStored(db, publicId);
  const check = (ls: { itemId: string; qty: number }[]) => ls.map((l) => `${l.itemId}×${l.qty}`).sort().join();
  if (!o || check(o.lines) !== check(rows)) return { ok: false, reason: "key-reused", message: "That request was already used for a different check." };
  return { ok: true, publicId, ticket: o.ticket, placedAt: o.placedAt, readyAt: o.readyAt, items: o.lines.reduce((s, l) => s + l.qty, 0), replayed: true, rows: 0 };
}
