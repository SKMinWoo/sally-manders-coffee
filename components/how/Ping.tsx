"use client";

import { useEffect, useState } from "react";

type Answer = { ok: boolean; ms: number } | null;

// the board and the walkthrough both show it, so one request answers for both
let asked: Promise<Answer> | null = null;

const ask = (base: string): Promise<Answer> =>
  (asked ??= (async () => {
    const from = performance.now();
    try {
      const r = await fetch(`${base}/api/v1/health`, { cache: "no-store" });
      const ms = performance.now() - from;
      return { ok: r.ok && ((await r.json()) as { status: string }).status === "ok", ms };
    } catch {
      return null;
    }
  })());

/**
 * The site's own health check, asked from the visitor's browser as the page opens and timed there and
 * back. It says what came back: a slow answer, an unhealthy one or none at all is shown as that. A
 * stopped clock (screenshots) asks nothing, since the time would differ on every run. `as` is who it
 * speaks to: a word for the board, or an engineer's sentence.
 */
export function Ping({ base, frozen, as = "word" }: { base: string; frozen: boolean; as?: "word" | "engineer" }) {
  const [answer, setAnswer] = useState<Answer | "waiting">("waiting");
  useEffect(() => {
    if (frozen) return;
    let gone = false;
    void ask(base).then((a) => !gone && setAnswer(a));
    return () => {
      gone = true;
    };
  }, [base, frozen]);

  if (frozen) return <>Clock stopped</>;
  if (answer === "waiting") return <>Asking…</>;
  if (!answer) return <>No answer</>;
  if (as === "word") return <>{answer.ok ? "Working now" : "Needs a look"}</>;
  const time = answer.ms < 1000 ? `${Math.round(answer.ms)} ms` : `${(answer.ms / 1000).toFixed(1)} s`;
  return <>{answer.ok ? "Healthy" : "Up, but not healthy"}: the health check answered your browser in {time}</>;
}
