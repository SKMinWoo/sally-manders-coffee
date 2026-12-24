"use client";

import Link from "next/link";
import type { CSSProperties, RefObject } from "react";
import cutaway from "@/components/front/cutaway.json";
import { formatMs } from "@/components/front/journey";
import front from "@/components/front/front.module.css";
import board from "@/components/how/how.module.css";
import { bars, QUIET } from "@/lib/code128";
import { formatMoney } from "@/lib/money";
import { sourceUrl } from "@/lib/site";
import { PARTS, TAKING, tookOf } from "./parts";
import { LAST, type Journey } from "./useJourney";
import s from "./journey.module.css";

// One order, told in the page's three places: the words over the shop (Tell), the shop itself going
// dark and lighting up part by part (Night), and the paper beside it (Menu, then Check). Room.tsx puts
// each in its place; useJourney.ts holds the order they all show.

export interface Choice {
  id: string;
  name: string;
  priceCents: number;
}

const [W, H] = cutaway.size as [number, number];
const walk = cutaway.walk as unknown as Record<string, [number, number, number, number]>;
/** Where the order comes in: just inside the front door. */
const DOOR = walk["door-in"]!.slice(0, 2) as [number, number];
const STOREROOM = PARTS[TAKING - 1]!;

const pct = (v: number, of: number) => `${((100 * v) / of).toFixed(3)}%`;
/** The way to part `i`: part to part while the order is taken, then each from the storeroom. */
const fromOf = (i: number) => (i === 0 ? DOOR : i < TAKING ? PARTS[i - 1]!.at : STOREROOM.at);
const wire = (i: number) => {
  const [x0, y0] = fromOf(i), [x1, y1] = PARTS[i]!.at;
  return `M${x0} ${y0} Q${(x0 + x1) / 2} ${Math.min(y0, y1) - 70} ${x1} ${y1}`;
};

/** What the phone's small picture shows while a part is told: the half of the shop it is in, or all of it. */
export const shotOf = (j: Journey) => (!j.order || !PARTS[j.step] ? undefined : PARTS[j.step]!.shot);

/** The first act's paper: three things to order, on the board the shop's jobs are later written on. */
export function Menu({ choices, onPick }: { choices: Choice[]; onPick: (id: string) => void }) {
  return (
    <div className={board.board}>
      <p className={`script ${board.boardTitle}`}>What&rsquo;ll it be?</p>
      <ul className={board.chalk} aria-label="Order one and follow it">
        {choices.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onPick(c.id)}>
              <b>{c.name}</b>
              <i aria-hidden="true" />
              <span className={board.chalkFigure}>{formatMoney(c.priceCents)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className={s.under}>
        Pick one and watch where your order goes. Nothing is charged. <Link href="/order">See the whole menu</Link>
      </p>
    </div>
  );
}

/** The second act's words: what to do, then the part the order is in, then what just happened. */
export function Tell({ j, choices, onPick, onNext, box }: {
  j: Journey;
  choices: Choice[];
  onPick: (id: string) => void;
  onNext: () => void;
  /** the words that change: the keyboard is put back here when the button it was on has gone */
  box: RefObject<HTMLDivElement | null>;
}) {
  const { order, step, done, playing, pending, refused } = j;
  const refocus = () => box.current?.focus({ preventScroll: true });
  const part = PARTS[step];
  const kicker = part ? `Part ${step + 1} of ${LAST}` : done ? "Eight parts, one order" : "A real order on this website";
  const title = part ? part.name : done ? "That was one order" : order ? "Here it comes" : "Follow one order";
  const line = part ? (order ? part.answer(order) : "waiting for an order") : done ? `the website did it in ${tookOf(order!)}` : order ? order.what : "through the whole shop";
  const ms = order && part ? part.ms(order) : null;
  return (
    <>
      <div>
        <p className={`cond ${s.kicker}`}>{kicker}</p>
        <h2 className={`block ${front.actTitle} ${s.title}`}>
          {title} <span className="script">{line}</span>
        </h2>
      </div>
      <div ref={box} className={s.tell} tabIndex={-1} role="group" aria-label="Your order">
        {part ? (
          <>
            <p className={s.say}>{part.job}</p>
            <p className={s.ways}>
              {order ? (
                <button type="button" onClick={j.hold}>{playing ? "Pause" : "Carry on"}</button>
              ) : (
                <button type="button" onClick={() => { j.again(); refocus(); }}>Pick something to order</button>
              )}
              <a href={sourceUrl(part.code)} aria-label={`The code for ${part.name.toLowerCase()}`}>The code</a>
              {ms !== null && <span>took {formatMs(ms)}</span>}
            </p>
          </>
        ) : done ? (
          <>
            <p className={s.say}>
              I slowed it down so you could watch. The lights are on again, and your guest is the one with the flag.
            </p>
            <p className={s.ways}>
              <button type="button" className={s.next} onClick={onNext}>What keeps it running</button>
              <button type="button" onClick={() => { j.play(); refocus(); }}>Watch again</button>
              <button type="button" onClick={() => { j.again(); refocus(); }}>Order again</button>
            </p>
          </>
        ) : order ? (
          <p className={s.say}>Your order is on its way in.</p>
        ) : (
          <>
            <p className={s.say} role={refused ? "alert" : undefined}>
              {refused ?? (pending ? "Sending it…" : "Pick something. Each part of the shop lights up when your order gets to it.")}
            </p>
            <p className={s.picks}>
              {choices.map((c) => (
                <button key={c.id} type="button" disabled={pending} onClick={() => { onPick(c.id); refocus(); }}>
                  {c.name} <span>{formatMoney(c.priceCents)}</span>
                </button>
              ))}
            </p>
          </>
        )}
        <span className="visually-hidden" role="status">
          {order && part ? `${part.name}: ${part.answer(order)}` : done ? "Your order has been through every part of the shop." : ""}
        </span>
      </div>
    </>
  );
}

/** The second act's paper: the guest check, with a line for each part, in the order it wrote it. */
export function Check({ j }: { j: Journey }) {
  const { order, seen, step } = j;
  const saved = order && seen >= TAKING ? bars(order.publicId) : null;
  const rows = (from: number, to: number) => (
    <ol start={from + 1}>
      {PARTS.slice(from, to).map((p, n) => {
        const i = from + n;
        const on = order !== null && i < seen;
        return (
          <li key={p.key} data-part={p.key} data-on={on ? "" : undefined} data-now={step === i ? "" : undefined}>
            <button type="button" aria-pressed={step === i} onClick={() => j.look(i)}>
              <span className={s.n} aria-hidden="true">{i + 1}</span>
              <span className={s.who}>{p.name}</span>
              <span className={s.pen}>{on && <span>{p.tag(order)}</span>}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
  return (
    <div className={s.checkCol}>
      <div className="steel-rail" aria-hidden="true" />
      <div className={s.check}>
        <p className={s.checkTop}>Guest check</p>
        <p className={s.half}>These four take your order</p>
        {rows(0, TAKING)}
        <p className={s.half}>These four read it from the storeroom</p>
        {rows(TAKING, LAST)}
        <div className={s.saved}>
          {saved ? (
            <svg viewBox={`0 0 ${saved.modules - 2 * QUIET} 1`} height={30} preserveAspectRatio="none" role="img" aria-label={`Barcode of order ${order!.publicId}`}>
              <path d={saved.bars.map(({ x, w }) => `M${x - QUIET} 0h${w}v1h-${w}z`).join("")} fill="currentColor" />
            </svg>
          ) : (
            <p>{order ? "Not saved yet" : "Nothing ordered yet"}</p>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The shop with its lights off, laid over the model: a shade with a hole for each part the order has
 * reached, the order's way between them, and a number on each. The guests walk on underneath it.
 */
export function Night({ j, on }: { j: Journey; on: boolean }) {
  const { order, step, seen, playing, done } = j;
  const now = PARTS[step];
  // with no order yet, a part looked at is lit on its own
  const lit = (i: number) => (order ? i < seen : i === step);
  const light = Object.fromEntries([...PARTS.map((_, i) => [`--l${i}`, lit(i) ? 1 : 0]), ["--all", done ? 1 : 0]]) as CSSProperties;
  return (
    <div className={s.night} data-on={on ? "" : undefined} style={light} aria-hidden="true">
      <div className={s.shade} />
      <svg className={s.wires} viewBox={`0 0 ${W} ${H}`}>
        {PARTS.map((p, i) => (
          <g key={p.key} data-on={order && i < seen ? "" : undefined}>
            <path d={wire(i)} className={s.way} />
            <path d={wire(i)} pathLength={1} className={s.run} />
          </g>
        ))}
      </svg>
      {PARTS.map((p, i) => (
        <span key={p.key} className={s.bead} data-bead={p.key} data-on={lit(i) ? "" : undefined} data-now={step === i ? "" : undefined} style={{ left: pct(p.at[0], W), top: pct(p.at[1], H) }}>
          {i + 1}
          <span className={s.tag} data-side={p.side}>{order && i < seen ? p.tag(order) : p.name}</span>
        </span>
      ))}
      {order && now && playing && (
        <span key={step} className={s.slip}
          style={{ "--x0": pct(fromOf(step)[0], W), "--y0": pct(fromOf(step)[1], H), "--x1": pct(now.at[0], W), "--y1": pct(now.at[1], H) } as CSSProperties} />
      )}
    </div>
  );
}
