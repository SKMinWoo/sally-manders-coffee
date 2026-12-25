import { and, asc, count, eq, gt, gte, lte, or, sql, sum, type SQL } from "drizzle-orm";
import type { ShopDate } from "@/lib/time";
import type { Db } from "@/server/platform/db/client";
import { menuItems, orderLines, orders } from "@/server/platform/db/schema";

/** Before this day, orders are drills (./drill.ts), not the shop's: no figure or page ever counts one. */
export const OPENED: ShopDate = "2000-01-01";

/**
 * The one filter every read of `orders` goes through. Simulated days are written ahead of time
 * (docs/decisions/0002), so without it a read would show orders that haven't happened yet; and the
 * drills keep theirs on days before the shop opened, so it leaves those out too.
 */
export function placedBy(asOf: Date): SQL {
  return and(lte(orders.placedAt, asOf), gte(orders.day, OPENED))!;
}

/** Orders placed on `day` up to `asOf`. */
export async function countOrders(db: Db, day: ShopDate, asOf: Date): Promise<number> {
  const [row] = await db.select({ n: count() }).from(orders).where(and(eq(orders.day, day), placedBy(asOf)));
  return row?.n ?? 0;
}

/** Orders placed after `from` and up to `asOf`, whatever their day: how busy the counter is right now. */
export async function countPlacedBetween(db: Db, from: Date, asOf: Date): Promise<number> {
  const [row] = await db.select({ n: count() }).from(orders).where(and(gt(orders.placedAt, from), placedBy(asOf)));
  return row?.n ?? 0;
}

/** One guest through the front door: when they ordered, when the cup was up, and how much they carried. */
export interface Footfall {
  placedAt: Date;
  readyAt: Date;
  /** cups and plates on the order (the sum of its lines' quantities) */
  items: number;
  source: "sim" | "visitor";
}

/**
 * Orders placed after `from` and up to `asOf`, oldest first, with no ids, lines or visitor hash:
 * the guests the home page walks across the model. Nothing past `asOf` comes back, the way
 * nothing does from any other read.
 */
export async function listFootfall(db: Db, from: Date, asOf: Date): Promise<Footfall[]> {
  const rows = await db
    .select({ placedAt: orders.placedAt, readyAt: orders.readyAt, source: orders.source, items: sum(orderLines.qty).mapWith(Number) })
    .from(orders)
    .innerJoin(orderLines, eq(orderLines.orderId, orders.id))
    .where(and(gt(orders.placedAt, from), placedBy(asOf)))
    .groupBy(orders.id)
    .orderBy(asc(orders.placedAt), asc(orders.id));
  return rows;
}

/** What placing an order needs to know about the rail, all read at one instant. */
export interface RailRead {
  /** the number on the day's newest visitor ticket: the next order takes the one after it */
  lastTicket: number;
  /** this visitor's orders since the start of the rate limit's window */
  mine: number;
  /** the order already placed with this request key, if there is one */
  already: string | null;
}

/**
 * One statement, so one snapshot, and that is what makes the limits exact without a lock. An order
 * is stored only if nobody has taken the ticket after `lastTicket`, so an order that gets ticket N
 * was counted from a snapshot holding every ticket before N, the visitor's own among them. Reading
 * the counts apart from the ticket let twenty requests at once all see "none yet" and all pass.
 *
 * It takes the highest ticket, not a count of them, so a removed order can't make the next ticket
 * one that is already taken. There is no "up to now" bound: a visitor's order is never written
 * ahead, and a bound hid an order stored a moment ago by a request that started a moment later.
 */
export async function readRail(db: Db, day: ShopDate, visitorHash: string, from: Date, requestKey: string | null): Promise<RailRead> {
  const [row] = await db
    .select({
      lastTicket: sql<number>`coalesce(max(substring(${orders.ticket} from 3)::int) filter (where ${orders.day} = ${day}), 0)::int`,
      mine: sql<number>`(count(*) filter (where ${orders.visitorHash} = ${visitorHash} and ${orders.placedAt} > ${from.toISOString()}::timestamptz))::int`,
      already: sql<string | null>`max(${orders.publicId}) filter (where ${orders.requestKey} = ${requestKey}::text)`,
    })
    .from(orders)
    .where(and(eq(orders.source, "visitor"), or(eq(orders.day, day), eq(orders.visitorHash, visitorHash), requestKey ? eq(orders.requestKey, requestKey) : undefined)));
  return row!;
}

export type NewOrder = {
  publicId: string; day: ShopDate; ticket: string; placedAt: Date; readyAt: Date;
  subtotalCents: number; taxCents: number; visitorHash: string; requestKey: string | null;
};
export type NewLine = { itemId: string; qty: number; priceCents: number };

/**
 * One visitor order and its lines, in one statement: Postgres stores all of it or none of it. Neon's
 * HTTP driver has no transactions, and it used to be two inserts with a delete if the second failed.
 */
export async function insertOrder(db: Db, o: NewOrder, lines: NewLine[]): Promise<void> {
  const rows = JSON.stringify(lines.map((l) => ({ item_id: l.itemId, qty: l.qty, price_cents: l.priceCents })));
  await db.execute(sql`
    with o as (
      insert into orders (public_id, day, ticket, source, placed_at, ready_at, subtotal_cents, tax_cents, visitor_hash, request_key)
      values (${o.publicId}, ${o.day}, ${o.ticket}, 'visitor', ${o.placedAt.toISOString()}, ${o.readyAt.toISOString()},
              ${o.subtotalCents}, ${o.taxCents}, ${o.visitorHash}, ${o.requestKey})
      returning id
    )
    insert into order_lines (order_id, item_id, qty, price_cents)
    select o.id, l.item_id, l.qty, l.price_cents
    from o, jsonb_to_recordset(${rows}::jsonb) as l(item_id text, qty int, price_cents int)`);
}

export interface OrderView {
  publicId: string;
  day: ShopDate;
  ticket: string;
  source: "sim" | "visitor";
  placedAt: Date;
  readyAt: Date;
  subtotalCents: number;
  taxCents: number;
  lines: { itemId: string; name: string; qty: number; priceCents: number }[];
}

/** One order by its public id, with its lines in board order; undefined if there is none (yet). */
export const findOrder = (db: Db, publicId: string, asOf: Date) => readOrder(db, publicId, placedBy(asOf));

/** The same as stored, whatever its time: for a repeat of the request that stored it (place.ts). */
export const findStored = (db: Db, publicId: string) => readOrder(db, publicId);

async function readOrder(db: Db, publicId: string, when?: SQL): Promise<OrderView | undefined> {
  const [o] = await db
    .select({
      id: orders.id,
      publicId: orders.publicId,
      day: orders.day,
      ticket: orders.ticket,
      source: orders.source,
      placedAt: orders.placedAt,
      readyAt: orders.readyAt,
      subtotalCents: orders.subtotalCents,
      taxCents: orders.taxCents,
    })
    .from(orders)
    .where(and(eq(orders.publicId, publicId), when));
  if (!o) return undefined;
  const lines = await db
    .select({ itemId: orderLines.itemId, name: menuItems.name, qty: orderLines.qty, priceCents: orderLines.priceCents })
    .from(orderLines)
    .innerJoin(menuItems, eq(menuItems.id, orderLines.itemId))
    .where(eq(orderLines.orderId, o.id))
    .orderBy(asc(menuItems.sort));
  const { id: _id, ...rest } = o;
  return { ...rest, lines };
}
