"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { shopDb } from "@/server/platform/db/client";
import { clientIp, placeVisitorOrder, visitorHashOf, type Span } from "@/server/orders";
import { now } from "@/server/platform/clock";

export type OrderState = { message: string } | null;

/** What the home page's drawer is told about the order it just hung up, so it can draw the guest at once. */
export type HereState =
  | {
      ok: true; publicId: string; ticket: string; placedAt: number; readyAt: number; items: number;
      /** what the server did for this order, each step timed as it ran, and the rows it wrote */
      spans: Span[]; rows: number; replayed: boolean;
    }
  | { ok: false; message: string }
  | null;

/** The check arrives as JSON in one form field; placeVisitorOrder validates every part of it. */
async function place(form: FormData) {
  const json = form.get("lines");
  if (typeof json !== "string" || json.length > 2_000) return { ok: false as const, message: "That check couldn't be read." };
  let lines: unknown;
  try {
    lines = JSON.parse(json);
  } catch {
    return { ok: false as const, message: "That check couldn't be read." };
  }
  // the browser's key for this check, so a retry of it is the same order; none without JavaScript
  const key = form.get("key");
  try {
    return await placeVisitorOrder(await shopDb(), { lines }, {
      visitorHash: visitorHashOf(clientIp(await headers())),
      now: now(),
      requestKey: typeof key === "string" && key ? key : null,
    });
  } catch (err) {
    // the check stays as it was and carries the same key, so sending it again can't order twice
    console.error("order not placed", err);
    return { ok: false as const, message: "The kitchen didn't answer. Your check is still here: try again, and it can't be placed twice." };
  }
}

/** "Put it on the rail" on the order page: on to the order's own page. */
export async function putOnRail(_prev: OrderState, form: FormData): Promise<OrderState> {
  const result = await place(form);
  if (!result.ok) return { message: result.message };
  redirect(`/order/${result.publicId}`);
}

/** The same, from the drawer beside the model: the visitor stays, and watches their guest walk in. */
export async function placeHere(_prev: HereState, form: FormData): Promise<HereState> {
  const result = await place(form);
  if (!result.ok) return { ok: false, message: result.message };
  const { publicId, ticket, placedAt, readyAt, items, spans, rows, replayed } = result;
  return { ok: true, publicId, ticket, placedAt: +placedAt, readyAt: +readyAt, items, spans, rows, replayed };
}
