"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { FOOTFALL_WINDOW_MS } from "@/server/api/v1";
import { clientIp, findOrder, listFootfall, placeVisitorOrder, visitorHashOf, type Span } from "@/server/orders";
import { now } from "@/server/platform/clock";
import { shopDb } from "@/server/platform/db/client";
import { daySummary } from "@/server/reporting";

/** One order, and what the rest of the shop could say about it straight afterwards. */
export interface Sent {
  ok: true;
  publicId: string;
  ticket: string;
  placedAt: number;
  readyAt: number;
  items: number;
  /** "1 Latte": what was stored, read back, not what was sent */
  what: string;
  /** before tax, as stored */
  subtotalCents: number;
  /** each step of taking it, timed as it ran */
  spans: Span[];
  /** the day's orders so far as the sales report counts them, this one included */
  dayOrders: number;
  /** guests the public API would name if it were asked now, this one included */
  guests: number;
  /** what each of the two reads took */
  ms: { guests: number; books: number };
}
export type SentState = Sent | { ok: false; message: string };

const Input = z.strictObject({ item: z.string().min(1).max(40), key: z.uuid().nullable() });

async function timed<T>(run: () => Promise<T>): Promise<[T, number]> {
  const t0 = performance.now();
  return [await run(), performance.now() - t0];
}

/**
 * "Follow one order" on the home page: a real order through the same function as every other, then the
 * reads other parts of the shop make, run now, so the page only shows what the database said back.
 */
export async function sendOne(raw: unknown): Promise<SentState> {
  const input = Input.safeParse(raw);
  if (!input.success) return { ok: false, message: "That order couldn't be read." };
  try {
    const db = await shopDb();
    const at = now();
    const placed = await placeVisitorOrder(db, { lines: [{ itemId: input.data.item, qty: 1 }] }, {
      visitorHash: visitorHashOf(clientIp(await headers())),
      now: at,
      requestKey: input.data.key,
    });
    if (!placed.ok) return { ok: false, message: placed.message };
    const { publicId, ticket, placedAt, readyAt, items, spans } = placed;
    const order = await findOrder(db, publicId, at);
    if (!order) throw new Error("the order just stored could not be read back");
    const [[street, guestsMs], [books, booksMs]] = await Promise.all([
      timed(() => listFootfall(db, new Date(+at - FOOTFALL_WINDOW_MS), at)),
      timed(() => daySummary(db, order.day, at)),
    ]);
    return {
      ok: true, publicId, ticket, placedAt: +placedAt, readyAt: +readyAt, items, spans,
      what: order.lines.map((l) => `${l.qty} ${l.name}`).join(", "),
      subtotalCents: order.subtotalCents,
      dayOrders: books.orders,
      guests: street.length,
      ms: { guests: guestsMs, books: booksMs },
    };
  } catch (err) {
    console.error("the journey's order failed", err);
    return { ok: false, message: "The kitchen didn't answer. Try it again in a moment." };
  }
}
