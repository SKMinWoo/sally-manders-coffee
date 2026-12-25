"use client";

import { useState, useTransition } from "react";
import { drill, tryBrief, type DrillState } from "@/app/drills/actions";
import { sourceUrl } from "@/lib/site";
import s from "./drills.module.css";

type Kind = "twice" | "rush" | "penny" | "brief";

/** The four ways in, and what is supposed to stop each. */
const TRIES: { kind: Kind; title: string; say: string; rule: string; code: string; test: string }[] = [
  {
    kind: "twice",
    title: "Send an order twice",
    say: "One latte, sent two times at the same moment, as if you tapped twice by accident.",
    rule: "Every order has its own number, and the shop keeps only one order per number.",
    code: "server/orders/place.ts",
    test: "server/orders/place.test.ts",
  },
  {
    kind: "rush",
    title: "Send twenty at once",
    say: "Twenty separate orders from one person, all at the same moment.",
    rule: "One person can place five orders in ten minutes, however fast they send them.",
    code: "server/orders/repository.ts",
    test: "server/orders/place.test.ts",
  },
  {
    kind: "penny",
    title: "Pay a penny",
    say: "A latte, with the price changed to one cent.",
    rule: "You can only say what you want and how many. The shop looks up the price itself.",
    code: "server/orders/place.ts",
    test: "server/orders/place.test.ts",
  },
  {
    kind: "brief",
    title: "Make up a number",
    say: "An AI writes the manager’s morning note. Pretend to be it, and slip in a number.",
    rule: "The AI may never write a number. It writes {orders}, and the shop fills in the real one.",
    code: "server/brief/guard.ts",
    test: "server/brief/brief.test.ts",
  },
];

type Result = { kind: Kind; sent: string; report: DrillState } | { kind: "brief"; sent: string; brief: { ok: boolean; what: string } };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * "Try to break it": four attacks a visitor can send, each run for real when pressed (app/drills,
 * server/orders/drill.ts), and the server's own answer beside them. Whether it held is judged from
 * the rows counted in Postgres afterwards, so if one ever gets through, this says so.
 */
export function Drills() {
  const [picked, setPicked] = useState<Kind>("twice");
  const [draft, setDraft] = useState("Sales were up by half yesterday, with {orders} orders.");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const t = TRIES.find((x) => x.kind === picked)!;

  const run = (kind: Kind) => {
    setPicked(kind);
    start(async () => {
      try {
        if (kind === "brief") {
          const brief = await tryBrief(draft);
          setResult({ kind, sent: draft, brief });
        } else {
          const report = await drill(kind);
          setResult({ kind, sent: "refused" in report ? "" : JSON.stringify(report.sent, null, 1).replace(/\n\s*/g, " "), report });
        }
      } catch {
        setResult({ kind, sent: "", report: { refused: "The server didn’t answer. Try it again in a moment." } });
      }
    });
  };

  const shown = result?.kind === picked && !pending ? result : null;
  return (
    <section id="break-it" className={s.drills} aria-labelledby="break-title">
      <div className={s.head}>
        <p className={`cond ${s.kicker}`}>Nothing here is staged</p>
        <h2 id="break-title" className={`block ${s.title}`}>Try to break it</h2>
        <p className={s.lede}>
          Four ways to cheat the shop. Press one and it really happens, and the shop should say no. The slip shows what
          you sent, what came back, and what was saved.
        </p>
      </div>

      <ul className={s.tries}>
        {TRIES.map((x) => (
          <li key={x.kind} data-on={picked === x.kind ? "" : undefined}>
            <button type="button" aria-describedby={`try-${x.kind}`} disabled={pending} onClick={() => run(x.kind)}>
              {x.title}
            </button>
            <p id={`try-${x.kind}`}>{x.say}</p>
            {x.kind === "brief" && (
              <textarea aria-label="The line to send" rows={2} maxLength={300} value={draft} onChange={(e) => setDraft(e.target.value)} />
            )}
          </li>
        ))}
      </ul>

      <div className={s.answer} aria-live="polite" aria-busy={pending}>
        {pending ? (
          <p className={s.waiting}>Sending it…</p>
        ) : !shown ? (
          <p className={s.waiting}>Press one, and the shop’s answer prints here.</p>
        ) : (
          <Answer key={`${shown.kind}-${shown.sent}`} r={shown} />
        )}
        <p className={s.rule}>
          <b>What should stop it</b> {t.rule}
        </p>
        <p className={s.links}>
          <a href={sourceUrl(t.code)}>The code: {t.code.split("/").pop()}</a>
          <a href={sourceUrl(t.test)}>The test: {t.test.split("/").pop()}</a>
        </p>
      </div>
    </section>
  );
}

function Answer({ r }: { r: Result }) {
  if ("report" in r && "refused" in r.report) return <p className={s.waiting}>{r.report.refused}</p>;
  if ("brief" in r)
    return (
      <>
        <p className={s.stamp} data-held={r.brief.ok ? undefined : ""}>{r.brief.ok ? "It passes" : "Held"}</p>
        <dl className={s.rows}>
          <div><dt>Sent</dt><dd><code>{r.sent}</code></dd></div>
          <div><dt>Came back</dt><dd>{r.brief.what}</dd></div>
        </dl>
      </>
    );
  const d = r.report as Exclude<DrillState, { refused: string }>;
  const held = d.stored <= d.allowed;
  return (
    <>
      <p className={s.stamp} data-held={held ? "" : undefined}>{held ? "Held" : "It got through"}</p>
      <dl className={s.rows}>
        <div><dt>Sent{d.times > 1 && ` ×${d.times}`}</dt><dd><code>{r.sent}</code></dd></div>
        <div>
          <dt>Came back</dt>
          <dd>
            <ul>
              {d.answers.map((a) => (
                <li key={a.what} data-ok={a.ok ? "" : undefined}>
                  {a.what}
                  {a.times > 1 && <b> ×{a.times}</b>}
                </li>
              ))}
            </ul>
          </dd>
        </div>
        <div><dt>Saved</dt><dd><b>{plural(d.stored, "order")}</b> stored, of {d.times} sent, in {Math.round(d.ms)} ms</dd></div>
      </dl>
    </>
  );
}
