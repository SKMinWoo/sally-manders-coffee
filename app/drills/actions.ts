"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { guard } from "@/server/brief";
import { clientIp, DRILLS, runDrill, visitorHashOf, type DrillReport } from "@/server/orders";
import { shopDb } from "@/server/platform/db/client";

export type DrillState = DrillReport | { refused: string };

/** "Try to break it" on the home page: one of the three attacks on ordering (server/orders/drill.ts). */
export async function drill(kind: unknown): Promise<DrillState> {
  const k = z.enum(DRILLS).safeParse(kind);
  if (!k.success) return { refused: "There's no drill by that name." };
  try {
    return await runDrill(await shopDb(), k.data, { visitor: visitorHashOf(clientIp(await headers())) });
  } catch (err) {
    console.error("drill failed", err);
    return { refused: "The drill itself broke, which is a fair result. Try it again in a moment." };
  }
}

/** The figures a visitor's draft may use, by name; the real brief has the day's own. */
const KEYS = new Set(["orders", "sales", "wait"]);

/** The fourth: a sentence for the manager's brief, put through the guard every model's draft goes through. */
export async function tryBrief(draft: unknown): Promise<{ ok: boolean; what: string }> {
  const d = z.string().max(300).safeParse(draft);
  if (!d.success) return { ok: false, what: "Keep it under 300 characters." };
  const v = guard(d.data, KEYS);
  return v.ok ? { ok: true, what: "It would be kept: every number in it comes from the database." } : { ok: false, what: `Turned back: ${v.reason}.` };
}
