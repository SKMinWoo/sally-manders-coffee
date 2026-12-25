// Timing one order as it runs. Each step is timed around the very call that does the work, in the
// request that placed the order, so what the page shows is that order's own times, not an average
// and not an animation's. A step that runs twice (a lost race for a ticket) adds to its own total.

/** What the server does for an order, in order: read it, price it, quote its wait, take a ticket, store it. */
export const STEPS = ["check", "price", "quote", "ticket", "store"] as const;
export type Step = (typeof STEPS)[number];

export interface Span {
  step: Step;
  ms: number;
  /** how many times it ran: more than one when others reached for the same ticket */
  runs: number;
}

export function stopwatch() {
  const spans: Span[] = [];
  const time = async <T>(step: Step, work: () => T | Promise<T>): Promise<T> => {
    const from = performance.now();
    try {
      return await work();
    } finally {
      const ms = performance.now() - from;
      const had = spans.find((s) => s.step === step);
      if (had) {
        had.ms += ms;
        had.runs++;
      } else spans.push({ step, ms, runs: 1 });
    }
  };
  return { time, spans };
}
