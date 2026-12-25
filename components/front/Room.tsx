"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { Order } from "@/lib/footfall";
import beauty from "@/public/cutaway/hero-beauty.webp";
import dark from "@/public/cutaway/hero-dark.webp";
import roof from "@/public/cutaway/hero-shell.webp";
import closed from "@/public/cutaway/hero-closed.webp";
import shade from "@/public/cutaway/hero-shade.webp";
import front from "@/public/cutaway/hero-front.webp";
import frontShade from "@/public/cutaway/hero-front-shade.webp";
import { Check, Menu, Night, shotOf, Tell, type Choice } from "@/components/journey/Journey";
import { useJourney } from "@/components/journey/useJourney";
import { Acts, ACTS, JOBS, ORDER, PARTS } from "./Acts";
import { Charts } from "./Charts";
import cutaway from "./cutaway.json";
import { FIXTURES, type FixtureKey } from "./fixtures";
import { GuestCaption, RailCount, useFootfall, useReducedMotion, type PlacedHere } from "./Guests";
import { Card, Model, type FixtureClaim, type Meta } from "./Model";
import type { NumbersData } from "./useLive";
import { XRay } from "./XRay";
import s from "./front.module.css";

const meta = cutaway as unknown as Meta;

/** Where the model pins and the acts change over it as the page scrolls (front.module.css's wide layout). */
const WIDE = "(min-width: 1001px)";

/**
 * The home page: one shop, and one order through it, told in four acts (what the shop is, the order,
 * the four jobs that keep it running, its parts). The same three places hold every act: the words over
 * the shop, the shop, and a piece of paper beside it.
 *
 * On a wide screen all three pin while four markers scroll past behind them, and whichever marker
 * crosses the middle of the screen is the act on show. Narrower, the model alone sticks to the top and
 * the acts scroll under it as ordinary sections, each with its paper in it. Either way the act switches
 * and scrollY is never read; the lights go down for the order, and the lamp off for the parts, as short
 * timed changes, never scrubbed by the scroll, so no stopping point leaves two scenes half there.
 */
export function Room({ lift, initial, asOf, frozen, base, claims, menuCount, choices, shop, jobs, board, parts, figures, replay }: {
  lift: boolean;
  initial: Order[];
  asOf: number;
  frozen: boolean;
  base: string;
  claims: Partial<Record<FixtureKey, FixtureClaim>>;
  menuCount: number;
  /** what there is to order from here */
  choices: Choice[];
  /** the words of the first act, the third and the fourth; the order writes the second's itself */
  shop: ReactNode;
  jobs: ReactNode;
  parts: ReactNode;
  /** the third act's paper: the board of four jobs */
  board: ReactNode;
  /** the live charts: today's figures as the server had them */
  figures: NumbersData;
  /** while the street is quiet: the busier quarter hour being replayed, already among `initial` */
  replay?: { from: number; until: number };
}) {
  const [act, setAct] = useState(0);
  // null until measured: the server can't know, so both layouts' papers are in its page, and CSS shows one
  const [wide, setWide] = useState<boolean | null>(null);
  const [picked, setPicked] = useState<FixtureKey | null>(null);
  const [hot, setHot] = useState<FixtureKey | null>(null);
  const [fresh, setFresh] = useState(0); // set when this visitor orders: the charts ask again at once
  const footfall = useFootfall(initial, asOf, frozen, base);
  const reduced = useReducedMotion();
  const story = useRef<HTMLElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const cardBox = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  // the visitor's own guest walks in, and the charts count the order, the moment it is stored
  const { add } = footfall;
  const sent = useCallback((o: PlacedHere) => {
    add(o);
    setFresh(Date.now());
  }, [add]);
  const journey = useJourney({ active: act === ORDER, reduced, onSent: sent });

  useEffect(() => {
    const mq = matchMedia(WIDE);
    const set = () => setWide(mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  // Which act is on. Wide, the markers behind the pin say, at the middle of the screen. Narrower the
  // sections do, at a line just under the stuck model: the first one still below it. (The model's foot is
  // observed, not worked out: it moves with the caption's lines and the width.)
  useEffect(() => {
    const el = story.current, col = column.current;
    if (wide === null || !el || !col) return;
    let io: IntersectionObserver | undefined;
    const watch = () => {
      io?.disconnect();
      const inView = new Set<number>();
      io = new IntersectionObserver(
        (es) => {
          for (const e of es) {
            const { step, act: a } = (e.target as HTMLElement).dataset;
            const i = Number(wide ? step : a);
            if (e.isIntersecting) inView.add(i);
            else inView.delete(i);
          }
          if (!inView.size) return;
          const next = wide ? Math.max(...inView) : Math.min(...inView);
          setAct(next);
          // leaving the parts puts their beads away, and the card with them
          if (next !== PARTS) {
            opener.current = null;
            setPicked(null);
            setHot(null);
          }
        },
        { rootMargin: wide ? "-50% 0px -50% 0px" : `-${col.offsetHeight + 40}px 0px 0px 0px` },
      );
      for (const m of el.querySelectorAll<HTMLElement>(wide ? "[data-step]" : "[data-act]")) io.observe(m);
    };
    watch();
    const ro = wide ? null : new ResizeObserver(watch);
    ro?.observe(col);
    return () => {
      ro?.disconnect();
      io?.disconnect();
    };
  }, [wide]);

  // A picked part's card takes the list's place, so the keyboard goes to the card with it, and back to
  // the bead or the line it came from when the card is closed.
  const pickPart = useCallback((k: FixtureKey | null) => {
    if (k && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    setPicked(k);
  }, []);
  useEffect(() => {
    if (!picked) {
      opener.current?.focus({ preventScroll: true });
      opener.current = null;
      return;
    }
    cardBox.current?.querySelector("button")?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPicked(null);
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [picked]);

  /** Brings an act's marker to the middle of the screen (wide; the line the observer watches) or its
   *  section to the model's foot (narrower); the observer then makes it the act. */
  const go = useCallback((i: number) => {
    const wide = matchMedia(WIDE).matches;
    const el = story.current?.querySelector<HTMLElement>(wide ? `[data-step="${i}"]` : `[data-act="${i}"]`);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({ block: wide ? "center" : "start", behavior: still ? "auto" : "smooth" });
  }, []);
  /** A link written on the server that means an act: a real link until this is here to catch it. */
  const follow = (e: MouseEvent) => {
    const to = (e.target as Element).closest<HTMLElement>("[data-go]");
    if (!to || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    go(Number(to.dataset.go));
  };

  // An order picked off the menu is told in the next act: go there, and put the keyboard there with it.
  const { send } = journey;
  const telling = useRef<HTMLDivElement>(null);
  const following = useRef(false);
  const pick = useCallback((item: string) => {
    send(item);
    following.current = true;
    go(ORDER);
  }, [send, go]);
  useEffect(() => {
    if (act !== ORDER || !following.current) return;
    following.current = false;
    telling.current?.focus({ preventScroll: true });
  }, [act]);

  const fixture = picked && FIXTURES.find((f) => f.key === picked)!;
  const extra: Partial<Record<FixtureKey, ReactNode>> = {
    rail: frozen ? null : <RailCount state={footfall} />,
    boards: `${menuCount} items today`,
  };
  // beside the model with the other papers; narrower, a sheet along the bottom of the screen
  const card = fixture && (
    <div ref={cardBox} className={s.cardDock}>
      <Card key={fixture.key} f={fixture} claim={claims[fixture.key]} extra={extra[fixture.key]} onClose={() => setPicked(null)} />
    </div>
  );

  // one set of charts, kept mounted so its figures survive leaving the act: wide, under the model in the
  // caption's place; narrower, with the four jobs they belong to
  const charts = <Charts initial={figures} footfall={footfall} base={base} active={act === JOBS} frozen={frozen} fresh={fresh} />;
  const papers = [
    <Menu key="menu" choices={choices} onPick={pick} />,
    <Check key="check" j={journey} />,
    board,
    <XRay key="xray" base={base} active={act === PARTS} claims={claims} picked={picked} hot={hot} onHot={setHot} onPick={pickPart} />,
  ];

  return (
    <section ref={story} className={s.story} data-night={act === ORDER ? "" : undefined} aria-label="The model" onClickCapture={follow}>
      <div className={s.pin}>
        <Acts
          act={act}
          wide={wide === true}
          go={go}
          words={[shop, <Tell key="tell" j={journey} choices={choices} onPick={pick} onNext={() => go(JOBS)} box={telling} />, jobs, parts]}
          papers={wide ? null : papers.map((p, i) => (i === JOBS ? <div key="jobs">{charts}{p}</div> : p))}
        />
        <div ref={column} className={s.modelCol}>
          {/* the Study's cut-out lands on the model's stage inside (Model.tsx names it "sally"), not on
              this column, which on a phone is narrower than the picture */}
          <div id="sally-model" className={s.set}>
            <Model
              meta={meta}
              beauty={beauty}
              dark={dark}
              roof={roof}
              closed={closed}
              shade={shade}
              front={front}
              frontShade={frontShade}
              lift={lift}
              view={act === PARTS ? "built" : "guests"}
              picked={picked}
              onPick={pickPart}
              hot={hot}
              onHot={setHot}
              coming={FIXTURES.filter((f) => claims[f.key]?.status === "coming").map((f) => f.key)}
              footfall={footfall}
              over={<Night j={journey} on={act === ORDER} />}
              shot={act === ORDER ? shotOf(journey) : undefined}
            />
          </div>
          <div className={s.below} data-charts={wide && act === JOBS ? "" : undefined}>
            <GuestCaption state={footfall} frozen={frozen} replay={replay} />
            {wide && charts}
          </div>
        </div>
        {/* the paper beside the model: the menu, then the check, the board and the parts, in one place */}
        {wide !== false && (
          <div className={s.sides}>
            {papers.map((p, i) => {
              const on = act === i && !(i === PARTS && card);
              return (
                <div key={ACTS[i]} className={s.side} data-side={i} data-on={on ? "" : undefined} inert={!on}>
                  {p}
                </div>
              );
            })}
            {card}
          </div>
        )}
        {wide === false && card}
      </div>
      {/* wide only: what the page scrolls past while the model is pinned, one marker an act */}
      <div className={s.steps} aria-hidden="true">
        {ACTS.map((title, i) => (
          <div key={title} data-step={i} />
        ))}
      </div>
    </section>
  );
}
