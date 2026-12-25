// "Follow one order": the parts of the shop an order touches, in the order the server does the work,
// and what each one had to say about this order. The first four take the order; the other four work
// from what was stored, and never hear from the first four, which is why their wires start at the
// storeroom. The barista is the only one that is pretend, and says so.

import type { Sent } from "@/app/journey/actions";
import { formatMoney } from "@/lib/money";
import { formatWait } from "@/lib/time";

export type PartKey = "till" | "menu" | "rail" | "storeroom" | "barista" | "dining" | "books" | "manager";

export interface Part {
  key: PartKey;
  name: string;
  /** its one job, for someone who has never seen code */
  job: string;
  /** what it answered about this order */
  answer: (o: Sent) => string;
  /** the same in a word or two, for its label on the model, and the side of its number the label sits */
  tag: (o: Sent) => string;
  side: "left" | "right";
  /** what the server spent on it, in milliseconds; null where nothing was timed */
  ms: (o: Sent) => number | null;
  /** on a phone, the part of the picture to move in on while it is told: the counter, the back, or none */
  shot?: "counter" | "back";
  /** the file that does it */
  code: string;
  /** where it is on the model, in the hero render's pixels (its light, in journey.module.css, is centred here) */
  at: readonly [number, number];
}

const spent = (o: Sent, ...steps: string[]) => o.spans.filter((x) => steps.includes(x.step)).reduce((n, x) => n + x.ms, 0);

export const PARTS: readonly Part[] = [
  {
    key: "till", name: "The till", job: "Checks that the order makes sense.",
    answer: (o) => `${o.what}, all good`, ms: (o) => spent(o, "check"),
    tag: (o) => o.what, side: "left",
    shot: "counter", code: "server/orders/place.ts", at: [2372, 806],
  },
  {
    key: "menu", name: "The menu", job: "Looks up the price itself, so nobody can make up their own.",
    answer: (o) => formatMoney(o.subtotalCents), ms: (o) => spent(o, "price"),
    tag: (o) => formatMoney(o.subtotalCents), side: "right",
    shot: "counter", code: "server/menu/repository.ts", at: [2700, 505],
  },
  {
    key: "rail", name: "The ticket rail", job: "Gives out the next ticket, and works out the wait from how busy it is.",
    answer: (o) => `Ticket ${o.ticket}, ready in ${formatWait((o.readyAt - o.placedAt) / 1000)}`, ms: (o) => spent(o, "quote", "ticket"),
    tag: (o) => o.ticket, side: "right",
    shot: "counter", code: "server/orders/wait.ts", at: [2560, 716],
  },
  {
    key: "storeroom", name: "The storeroom", job: "Saves the order for good. Everything after this reads it from here.",
    answer: (o) => `Saved as ${o.publicId}`, ms: (o) => spent(o, "store"),
    tag: () => "Saved", side: "right",
    shot: "back", code: "server/orders/repository.ts", at: [1989, 530],
  },
  {
    key: "barista", name: "The barista", job: "Makes the drink. This is the one pretend part, so the wait is worked out, not real.",
    answer: (o) => `Ready in ${formatWait((o.readyAt - o.placedAt) / 1000)}`, ms: () => null,
    tag: (o) => formatWait((o.readyAt - o.placedAt) / 1000), side: "right",
    shot: "counter", code: "server/simulator/day.ts", at: [2830, 815],
  },
  {
    key: "dining", name: "The dining room", job: "Lets your guest in to pick it up. They’re the one with the flag.",
    answer: (o) => (o.guests > 1 ? `You and ${(o.guests - 1).toLocaleString("en-US")} other${o.guests === 2 ? "" : "s"} in 15 minutes` : "Just you, for now"), ms: (o) => o.ms.guests,
    tag: () => "Your guest", side: "left",
    code: "server/api/v1.ts", at: [1850, 762],
  },
  {
    key: "books", name: "The books", job: "Adds the order to today’s sales.",
    answer: (o) => `Today: ${(o.dayOrders - 1).toLocaleString("en-US")} orders, now ${o.dayOrders.toLocaleString("en-US")}`, ms: (o) => o.ms.books,
    tag: (o) => `${o.dayOrders.toLocaleString("en-US")} orders`, side: "left",
    shot: "back", code: "server/reporting/metrics.ts", at: [1462, 455],
  },
  {
    key: "manager", name: "The manager", job: "Reads the day’s total each morning and writes the team a short note.",
    answer: () => "You’ll be in tomorrow’s total", ms: () => null,
    tag: () => "Tomorrow’s note", side: "left",
    shot: "back", code: "server/brief/write.ts", at: [1520, 612],
  },
];

/** The parts that take the order; the rest work from what the last of these stored. */
export const TAKING = 4;

/** How long each part is held while the order plays: the real times are far too short to see. */
export const HOLD_MS = 2300;

/** Everything the server was timed doing for this order, added up: "0.04 seconds". */
export function tookOf(o: Sent): string {
  const ms = PARTS.reduce((n, p) => n + (p.ms(o) ?? 0), 0);
  return ms < 10 ? "under a hundredth of a second" : `${(ms / 1000).toFixed(2)} seconds`;
}
