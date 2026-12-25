// The figures a brief may use: one complete Austin day, set against the same weekday a week
// before. Each has a key the writer puts where the figure goes, the words it's shown in, and the
// API path it comes from, so a reader can follow any number in a brief back to its source.

import { formatMoney } from "@/lib/money";
import { addDays, formatCheckDate, formatWait, hoursOf, weekdayOf, type ShopDate } from "@/lib/time";
import type { Db } from "@/server/platform/db/client";
import { daySummary, itemsSold, ordersByHour } from "@/server/reporting";

export type BriefFigure = {
  /** what the writer puts in braces where the figure goes: {orders} */
  key: string;
  /** what the figure is, for the writer and for a reader hovering it */
  label: string;
  /** the figure, the way the brief prints it: "$1,552", "7 am", "down 5%" */
  display: string;
  /** the API path it comes from: /api/v1/days/2026-11-12 */
  source: string;
};

/** What each figure is, in the words the writer is given: part of the prompt, so the evals read it from here. */
export const LABELS = {
  weekday: "The day of the week the brief is about",
  date: "The date the brief is about",
  orders: "Orders over the whole day",
  ordersChange: "Orders against the same weekday a week before",
  takings: "Takings, before tax",
  takingsChange: "Takings against the same weekday a week before",
  averageCheck: "The average check",
  typicalWait: "The typical wait, order to ready (the median)",
  longestWaits: "The longest waits (the slowest one order in twenty)",
  longestWaitsChange: "The longest waits against a week before",
  busiestHour: "The busiest hour",
  busiestHourOrders: "Orders in the busiest hour",
  topItem: "What sold most",
  topItemSold: "How many of it sold",
  visitorOrders: "Orders placed by visitors to the site (the rest are simulated)",
} as const;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The instant an Austin day is over: the first hour of the next one. */
export const endOf = (day: ShopDate): Date => hoursOf(addDays(day, 1))[0]!.start;

const count = (n: number) => n.toLocaleString("en-US");
const clockHour = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

/** "up 5%", "down 12%", "level"; for a wait, "8% quicker" or "3% slower". Null with nothing to compare. */
function change(now: number | null, then: number | null, wait = false): string | null {
  if (now === null || then === null || then === 0) return null;
  const pct = Math.round(((now - then) / then) * 100);
  if (pct === 0) return "level";
  if (wait) return pct < 0 ? `${-pct}% quicker` : `${pct}% slower`;
  return pct > 0 ? `up ${pct}%` : `down ${-pct}%`;
}

const figure = (key: string, label: string, display: string | null, source: string): BriefFigure | null =>
  display === null ? null : { key, label, display, source };

/** Every figure for a complete day; one with nothing to say (no orders a week ago) is left out. */
export async function dayFigures(db: Db, day: ShopDate): Promise<BriefFigure[]> {
  const before = addDays(day, -7);
  const [d, w, hours, items] = await Promise.all([
    daySummary(db, day, endOf(day)),
    daySummary(db, before, endOf(before)),
    ordersByHour(db, day, endOf(day)),
    itemsSold(db, day, endOf(day)),
  ]);
  const summary = `/api/v1/days/${day}`;
  const lastWeek = `/api/v1/days/${before}`;
  const peak = hours.reduce<(typeof hours)[number] | null>((best, h) => (!best || h.orders > best.orders ? h : best), null);
  const top = items[0];

  const all: (BriefFigure | null)[] = [
    { key: "weekday", label: LABELS.weekday, display: WEEKDAYS[weekdayOf(day)]!, source: summary },
    { key: "date", label: LABELS.date, display: formatCheckDate(day), source: summary },
    { key: "orders", label: LABELS.orders, display: count(d.orders), source: summary },
    figure("ordersChange", LABELS.ordersChange, change(d.orders, w.orders), lastWeek),
    { key: "takings", label: LABELS.takings, display: formatMoney(d.salesCents, { whole: true }), source: summary },
    figure("takingsChange", LABELS.takingsChange, change(d.salesCents, w.salesCents), lastWeek),
    figure("averageCheck", LABELS.averageCheck, d.orders ? formatMoney(Math.round(d.salesCents / d.orders)) : null, summary),
    figure("typicalWait", LABELS.typicalWait, d.waitP50 === null ? null : formatWait(d.waitP50), summary),
    figure("longestWaits", LABELS.longestWaits, d.waitP95 === null ? null : formatWait(d.waitP95), summary),
    figure("longestWaitsChange", LABELS.longestWaitsChange, change(d.waitP95, w.waitP95, true), lastWeek),
    peak && { key: "busiestHour", label: LABELS.busiestHour, display: clockHour(peak.hour), source: `${summary}/hours` },
    peak && { key: "busiestHourOrders", label: LABELS.busiestHourOrders, display: count(peak.orders), source: `${summary}/hours` },
    top ? { key: "topItem", label: LABELS.topItem, display: top.name, source: `${summary}/items` } : null,
    top ? { key: "topItemSold", label: LABELS.topItemSold, display: count(top.qty), source: `${summary}/items` } : null,
    { key: "visitorOrders", label: LABELS.visitorOrders, display: count(d.visitorOrders), source: summary },
  ];
  return all.filter((f): f is BriefFigure => f !== null);
}
