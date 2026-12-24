"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { placeHere, type HereState } from "@/app/order/actions";
import { RailCheck } from "@/app/order/RailCheck";
import { useCart } from "@/app/order/useCart";
import { MenuBoard } from "@/components/shop/MenuBoard";
import { formatPrice } from "@/lib/money";
import { formatWait } from "@/lib/time";
import type { MenuGroup, MenuRow } from "@/server/menu";
import { sourceUrl } from "@/lib/site";
import type { FixtureKey } from "./fixtures";
import { formatMs, type Followed, type Stop } from "./journey";
import s from "./front.module.css";

/** What the drawer needs from the server page: the board, and the wait for 0..50 items at this minute's load. */
export interface OrderMenu {
  menu: MenuRow[];
  groups: { id: MenuGroup; title: string }[];
  houseId: string;
  date: string;
  waits: number[];
}

/**
 * The board and the check, pulled out beside the model so a visitor can order without losing sight of
 * it, and then watch their own guest walk in. Not a dialog: the model stays live and reachable, and
 * the fixture card keeps the page's one role="dialog". The order goes through the same checks as the
 * order page (placeVisitorOrder), but the action answers instead of redirecting.
 */
export function OrderDrawer({
  id,
  open,
  onClose,
  onPlaced,
  order,
  following,
  trail,
  onHot,
  onReplay,
  onAgain,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  onPlaced: (o: Followed & { items: number }) => void;
  order: OrderMenu;
  /** the order this visitor just placed, while the drawer shows it, and its trail so far */
  following: Followed | null;
  trail: { stops: Stop[]; reached: number } | null;
  onHot: (k: FixtureKey | null) => void;
  onReplay: () => void;
  onAgain: () => void;
}) {
  const { menu, groups, houseId, date, waits } = order;
  const { cart, lines, items, payload, step, clear } = useCart(menu);
  const [state, action, pending] = useActionState<HereState, FormData>(placeHere, null);
  const handled = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ready = items ? formatWait(waits[Math.min(items, waits.length - 1)] ?? 0) : "—";

  // an order on the rail: its guest sets off on the model, and the check starts over
  useEffect(() => {
    if (!state?.ok || handled.current === state.publicId) return;
    handled.current = state.publicId;
    onPlaced(state);
    clear();
  }, [state, onPlaced, clear]);

  // a new face starts at its top: the check is at the foot of the board, so the ticket came in scrolled past
  const panel = useRef<HTMLElement>(null);
  const face = following?.publicId;
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [face]);

  // opening moves the reader into the drawer; closing is the page's job (focus back on the button)
  useEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true });
  }, [open]);

  return (
    <aside ref={panel} id={id} className={s.drawer} data-open={open ? "" : undefined} aria-label="Order" inert={!open}>
      <div className={s.drawerHead}>
        <h2 ref={heading} tabIndex={-1} className={`script ${s.drawerTitle}`}>
          {following ? "Follow it" : "Order here"}
        </h2>
        <button type="button" className={s.drawerClose} onClick={onClose} aria-label="Close the order">
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {following && trail ? (
        <Placed key={following.publicId} o={following} trail={trail} onHot={onHot} onReplay={onReplay} onAgain={onAgain} />
      ) : (
        <>
          <p className={`cond ${s.drawerLede}`}>Order something, then follow it through the system: each stop, and how long it took.</p>
          <MenuBoard compact idPrefix="drawer-" menu={menu} groups={groups} houseId={houseId} title="Today’s board" onAdd={(i) => step(i, 1)} counts={cart} />
          <RailCheck
            className={s.drawerCheck}
            action={action}
            pending={pending}
            message={state && !state.ok ? state.message : undefined}
            date={date}
            ready={ready}
            lines={lines}
            payload={payload}
            onStep={step}
          />
        </>
      )}
    </aside>
  );
}

/**
 * Wide, at rest: the drawer's closed face, in the space beside the model it slides out over, so that
 * space reads as the counter rather than an empty column (ship-day panel, all four). It shows a corner
 * of the same chalkboard the drawer holds: the house drink and the first of each other section, from
 * today's menu table, and the wait for one item at this minute's load, the figure the check would show.
 * Its button opens the drawer, which comes out over it; the card fades as it does.
 */
export function OrderRest({ order, on, onOpen }: { order: OrderMenu; on: boolean; onOpen: (opener: HTMLElement) => void }) {
  const { menu, groups, houseId, waits } = order;
  // the house drink stands for its own section, so the warmer (the kolaches and tacos) makes the four
  const house = menu.find((m) => m.id === houseId);
  const rows = [house, ...groups.filter((g) => g.id !== house?.group).map((g) => menu.find((m) => m.group === g.id))]
    .filter((m): m is MenuRow => !!m)
    .slice(0, 4);
  return (
    <div className={s.rest} data-rest="" data-on={on ? "" : undefined}>
      <p className={`script ${s.restTitle}`}>Order here</p>
      <ul className={s.restBoard} aria-label={`From today’s board, ${menu.length} items`}>
        {rows.map((m) => (
          <li key={m.id} className={m.id === houseId ? s.restHouse : undefined}>
            <b>{m.name}</b>
            <i aria-hidden="true" />
            <span>
              <span className="visually-hidden">$</span>
              {formatPrice(m.priceCents)}
            </span>
          </li>
        ))}
        <li className={`cond ${s.restMore}`} aria-hidden="true">
          and {menu.length - rows.length} more on the board
        </li>
      </ul>
      <p className={s.restWait}>
        Order one thing now and it’s up in about <b>{formatWait(waits[1] ?? 0)}</b>.
      </p>
      <button type="button" className={s.restOpen} aria-controls="order-drawer" aria-expanded="false" onClick={(e) => onOpen(e.currentTarget)}>
        Open the board &rarr;
      </button>
    </div>
  );
}

/**
 * The order on the rail: its ticket, a countdown to ready, and every stop it made on the server with
 * the time each one took. The stops light one by one with the trail on the model (Room.tsx plays
 * both); the times are this order's own, so the page says it is showing them slowed down.
 */
function Placed({ o, trail, onHot, onReplay, onAgain }: {
  o: Followed;
  trail: { stops: Stop[]; reached: number };
  onHot: (k: FixtureKey | null) => void;
  onReplay: () => void;
  onAgain: () => void;
}) {
  // counted on this browser's clock from now, so a skew between it and the server's can't show a wrong wait
  const [end] = useState(() => Date.now() + (o.readyAt - o.placedAt));
  const [left, setLeft] = useState(o.readyAt - o.placedAt);
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, end - Date.now())), 1000);
    return () => clearInterval(id);
  }, [end]);
  const done = left <= 0;
  const total = o.spans.reduce((n, x) => n + x.ms, 0);
  return (
    <div className={s.placed}>
      <div role="status" className={s.placedHead}>
        <p className={s.placedClock} aria-live="off">{done ? "Ready" : formatWait(left / 1000)}</p>
        <p className={`cond ${s.placedKicker}`}>Order {o.ticket} · on the rail</p>
        <p className={s.placedNote}>{done ? "Up at the pass." : "until it’s up. Your guest is on the model, under the flag."}</p>
      </div>
      <h3 className={`cond ${s.stopsTitle}`}>
        What the server did <b>{formatMs(total)}</b>
      </h3>
      <ol className={s.stops}>
        {trail.stops.map((stop, i) => (
          <li key={stop.key} data-on={i < trail.reached ? "" : undefined} onPointerEnter={() => onHot(stop.key)} onPointerLeave={() => onHot(null)}>
            <span className={s.n} aria-hidden="true">{i + 1}</span>
            <span className={s.stopDid}>
              {stop.did}
              <a href={sourceUrl(stop.file)}>{stop.file.split("/").pop()}</a>
            </span>
            <span className={s.stopMs}>
              {stop.ms === null ? (
                <>
                  {formatWait((o.readyAt - o.placedAt) / 1000)}
                  <i>modelled</i>
                </>
              ) : (
                formatMs(stop.ms)
              )}
            </span>
          </li>
        ))}
      </ol>
      <p className={s.stopsNote}>Timed on the server while it handled this order. The trail on the model plays it back slowly.</p>
      <p className={s.placedWays}>
        <button type="button" onClick={onReplay}>Play the trail again</button>
        <Link href={`/order/${o.publicId}`}>Follow your order &rarr;</Link>
        <button type="button" onClick={onAgain}>Order something else</button>
      </p>
    </div>
  );
}
