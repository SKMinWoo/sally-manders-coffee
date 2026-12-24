// Following an order: the parts of the model it passes, in the order the server did the work
// (server/orders/place.ts), with that order's own times. The last stop is the only modelled one:
// nobody makes the coffee, so its wait comes from the simulator's arithmetic and says so.

import type { Span, Step } from "@/server/orders";
import type { FixtureKey } from "./fixtures";

export interface Stop {
  key: FixtureKey;
  /** what happened there, in the past tense */
  did: string;
  /** milliseconds the server spent on it; null for the making, which is modelled */
  ms: number | null;
  /** the file that did it */
  file: string;
}

/** Placed by this visitor, as the drawer's server action answered. */
export interface Followed {
  publicId: string;
  ticket: string;
  placedAt: number;
  readyAt: number;
  spans: Span[];
  rows: number;
}

/** How long each stop is held while the trail plays: the real times are far too short to watch. */
export const HOLD_MS = 1100;

export function stopsOf(o: Followed): Stop[] {
  const ms = (...steps: Step[]) => o.spans.filter((x) => steps.includes(x.step)).reduce((n, x) => n + x.ms, 0);
  const tries = o.spans.find((x) => x.step === "ticket")?.runs ?? 1;
  return [
    { key: "till", did: "Checked every line of the order", ms: ms("check"), file: "server/orders/place.ts" },
    { key: "boards", did: "Priced it from the menu, not the browser", ms: ms("price"), file: "server/menu/repository.ts" },
    { key: "rail", did: `Quoted the wait and took ticket ${o.ticket}${tries > 1 ? `, on try ${tries}` : ""}`, ms: ms("quote", "ticket"), file: "server/orders/wait.ts" },
    { key: "pantry", did: `Stored ${o.rows} rows in one statement`, ms: ms("store"), file: "server/orders/repository.ts" },
    { key: "machine", did: "Making it", ms: null, file: "server/simulator/day.ts" },
  ];
}

/** "0.4 ms", "12 ms": one decimal only where it says something. */
export const formatMs = (ms: number) => `${ms < 10 ? ms.toFixed(1) : Math.round(ms).toLocaleString("en-US")} ms`;
