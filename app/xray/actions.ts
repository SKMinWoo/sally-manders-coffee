"use server";

import { unstable_cache } from "next/cache";
import { sql } from "drizzle-orm";
import { latestBrief } from "@/server/brief";
import { listMenu } from "@/server/menu";
import { timeRail } from "@/server/orders";
import { now } from "@/server/platform/clock";
import { shopDb } from "@/server/platform/db/client";

/** One part's speed, and what exactly was timed. */
export type Speed = { ms: number; what: string };
export type Speeds = { at: number; parts: Partial<Record<"boards" | "rail" | "desk" | "pantry", Speed>> };

/**
 * The X-ray view's stopwatch: the reads four of the parts live on, each run once, one after another
 * so none waits on the next, on the database this page uses. Kept fifteen seconds, so a crowd
 * flipping the switch is one set of queries.
 */
const measure = unstable_cache(
  async (): Promise<Speeds> => {
    const db = await shopDb();
    const time = async (what: string, work: () => Promise<unknown>): Promise<Speed> => {
      const from = performance.now();
      await work();
      return { ms: performance.now() - from, what };
    };
    const pantry = await time("round trip to Postgres", () => db.execute(sql`select 1`));
    const boards = await time("reading the whole menu", () => listMenu(db));
    const rail = await time("reading the queue", () => timeRail(db, now()));
    const desk = await time("reading today's brief", () => latestBrief(db));
    return { at: Date.now(), parts: { pantry, boards, rail, desk } };
  },
  ["xray-speeds"],
  { revalidate: 15 },
);

export async function speeds(): Promise<Speeds | null> {
  try {
    return await measure();
  } catch (err) {
    console.error("x-ray not measured", err);
    return null; // the page then says nothing was measured, rather than showing an old figure as new
  }
}
