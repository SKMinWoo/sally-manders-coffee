"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Walk, World } from "@/lib/footfall";
import { FIXTURES, type Fixture, type FixtureKey } from "./fixtures";
import { GuestsLayer, type FootfallState } from "./Guests";
import { formatMs, type Stop } from "./journey";
import xrayMap from "./xray.json";
import type { Occluders, PegMeta } from "./pegs";
import { LEAVE_EVENT, type Leave } from "./leave";
import { ROOF_COOKIE } from "./roof";
import { ExhibitVisual } from "@/components/office/ExhibitVisual";
import type { Visual } from "@/server/office";
import s from "./front.module.css";

/** The renders' sizes for next/image: the model is most of a wide screen's width, all of a narrow one's. */
const SIZES = "(max-width: 1000px) 100vw, 90vw";
/** Above the default 75: the renders' painted grain and the pegs' faces soften visibly at 75. */
const QUALITY = 90;

export interface Meta {
  size: [number, number];
  anchors: Record<string, [number, number]>;
  walk: Walk;
  seats: [number, number, number, number][];
  zones: Record<string, [number, number][]>;
  /** the guests' peg sprites: their size, and where the feet and the 1.6 m mark fall in them */
  peg: PegMeta;
  /** the floor plan behind the render: the camera, the walking graph, the chairs and the obstacles */
  world: World;
  /** everything a figure can pass behind, cut from the render (pegs.ts's atlases) */
  occluders: Occluders;
}

/** A fixture's figure as the card prints it: from its card on /office, or none yet. */
export interface FixtureFigure {
  label: string;
  display: string;
}
export interface FixtureClaim {
  status: "running" | "coming";
  exhibit: number;
  figure: FixtureFigure | null;
  /** the exhibit's proof, drawn small; null until it has measured something */
  visual: Visual | null;
}

/** "guests": the lamp on, nothing pinned. "built": the lamp off and every fixture's bead out. */
export type View = "guests" | "built";

const pct = (v: number, of: number) => `${((100 * v) / of).toFixed(3)}%`;

export function Model({
  meta,
  beauty,
  dark,
  roof,
  closed,
  shade,
  front,
  frontShade,
  lift,
  view,
  picked,
  onPick,
  hot,
  onHot,
  coming,
  footfall,
  trail,
  xray,
}: {
  meta: Meta;
  beauty: StaticImageData;
  /** the same set with the reading lamp off, only its own bulbs lit: "Résumé, running" */
  dark: StaticImageData;
  roof: StaticImageData;
  /** the whole set, roof on: beauty + shade + roof composed into one picture (art/cutaway/closed.mjs);
   *  the portfolio's Study zooms in on a byte copy of it (public/study/shop-closed.webp) */
  closed: StaticImageData;
  /**
   * What the roof shades while it is on: the set in this page's own light with the roof's shadow
   * on the deck, the van and the rooms, the roof itself left out (cutaway.py's shade pass). The page
   * stacks beauty, this and the roof, which is exactly `closed`, so the swap at the lift changes no
   * pixel; then the shadow lets go as the roof rises, and only then.
   */
  shade: StaticImageData;
  /**
   * What stands in front of the roof and was cut out of it: the street lamp and its post, the sandwich
   * board and the truck's roof (art/cutaway/front.mjs). The roof is whole, so these go over it while it
   * lifts: `frontShade` as they look under the roof's shadow, crossing to `front` as that shadow lets
   * go. Beauty, shade, roof and `frontShade` are still exactly `closed`.
   */
  front: StaticImageData;
  frontShade: StaticImageData;
  /** arrive roofed and lift it off (decided on the server: see roof.ts) */
  lift: boolean;
  view: View;
  picked: FixtureKey | null;
  onPick: (k: FixtureKey | null) => void;
  /** the fixture pointed at or focused, here or in the list beside the model: its bead shows its name */
  hot: FixtureKey | null;
  onHot: (k: FixtureKey | null) => void;
  /** the parts not running yet, whose beads are dashed */
  coming: readonly FixtureKey[];
  footfall: FootfallState;
  /** the visitor's own order being followed: its stops, and how many it has reached (journey.ts) */
  trail: { stops: Stop[]; reached: number } | null;
  /** the X-ray view: every bead wears the name of the file behind it */
  xray: boolean;
}) {
  const [W, H] = meta.size;
  const [roofState, setRoof] = useState<"on" | "lifting" | "off" | "closing" | "lowering">(lift ? "on" : "off");
  const stage = useRef<HTMLDivElement>(null);
  const leaving = useRef<Leave | null>(null);

  useEffect(() => {
    if (!lift) return;
    // Arriving by the Study's zoom, the roof waits for the set to land on the model and settle, then
    // a beat so the landing reads as its own moment; otherwise a beat to see the shop with its roof
    // on, then up it comes. Either way only once the page is revealed: page.tsx's ARRIVE script
    // catches that before React is here, and a page the Study pre-loaded mounts long before it.
    // And only once the pictures it uncovers are in: on a cold load over a phone's connection the roof
    // came up off an empty stage for half a second (2026-11-24). If one never arrives, the roof stays on.
    let id: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    const up = (after: number) => {
      if (!gone) id = setTimeout(() => setRoof("lifting"), after);
    };
    const uncovered = [...document.querySelectorAll<HTMLImageElement>("#sally-model img[data-uncovered]")];
    // by its load event: a decode() started while the image is still settling can reject
    const inPicture = (img: HTMLImageElement) =>
      img.complete && img.naturalWidth ? undefined : new Promise((go) => img.addEventListener("load", go, { once: true }));
    const pictured = Promise.all(uncovered.map(inPicture));
    const arrival = (window as { __sallyArrival?: Promise<"landed" | "plain"> }).__sallyArrival ?? Promise.resolve("plain");
    void Promise.all([arrival, pictured]).then(([how]) => up(how === "landed" ? 300 : 700), () => {});
    return () => {
      gone = true;
      clearTimeout(id);
    };
  }, [lift]);

  const hand = useCallback(() => {
    const el = stage.current, r = el?.getBoundingClientRect();
    const src = el?.querySelector<HTMLImageElement>("img[data-arrives]")?.currentSrc;
    requestAnimationFrame(() => leaving.current?.(r && src ? { x: r.left, y: r.top, w: r.width, h: r.height, img: src } : null));
  }, []);

  // Leaving for the résumé (components/shop/BackLink.tsx), the roof goes back on, and once the set stands closed the
  // résumé is told where it is and which picture it wears, so its camera starts from this very model. Out of view, or
  // with the roof still in the air, the link just goes.
  useEffect(() => {
    const go = (e: Event) => {
      const el = stage.current, r = el?.getBoundingClientRect();
      if (!r || leaving.current || roofState === "lifting" || r.bottom < r.height * 0.6 || r.top > innerHeight - r.height * 0.6) return;
      e.preventDefault();
      leaving.current = (e as CustomEvent<Leave>).detail;
      if (roofState === "off") setRoof("closing");
      else hand();
    };
    // the browser's own back button brings this page back as it was left: open it again
    const shown = (e: PageTransitionEvent) => {
      if (!e.persisted || !leaving.current) return;
      leaving.current = null;
      setRoof("off");
    };
    addEventListener(LEAVE_EVENT, go);
    addEventListener("pageshow", shown);
    return () => {
      removeEventListener(LEAVE_EVENT, go);
      removeEventListener("pageshow", shown);
    };
  }, [roofState, hand]);

  // the roof's pictures were let go when it lifted: they are back (from the cache) before it starts down
  useEffect(() => {
    if (roofState === "closing") {
      const all = [...(stage.current?.querySelectorAll("img") ?? [])].filter((i) => i.dataset.uncovered !== undefined || i.dataset.arrives !== undefined);
      let gone = false;
      void Promise.race([Promise.all(all.map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 800))]).then(() => !gone && setRoof("lowering"));
      return () => { gone = true; };
    }
    if (roofState === "on" && leaving.current) hand();
  }, [roofState, hand]);

  const lifted = () => {
    if (leaving.current) return setRoof("on");
    setRoof("off");
    document.cookie = `${ROOF_COOKIE}=1; path=/; SameSite=Lax`; // a session cookie: the rest of this visit arrives open
  };

  const built = view === "built";
  const move = roofState === "lifting" ? s.lifting : roofState === "lowering" ? s.lowering : roofState === "closing" ? s.closing : "";

  // The model is always seen whole and never covered: the beads are the only marks on it, each a
  // fixed point that names itself on hover, and the card a bead opens sits beside the model.
  return (
    <div className={built && !trail ? s.built : undefined} data-xray={xray ? "" : undefined}>
      {/* the Study's cut-out lands on this frame (the portfolio's ZoomLink names it the same): it is
          exactly the render at every width (narrow, wider than the column and shifted left), and it
          arrives showing the very file the Study flies in (hero-closed.webp), so the morph is one
          picture moving and scaling. Inline, so no CSS module can rename it out of step with the Study. */}
      <div ref={stage} className={s.stage} data-roof={roofState} style={{ viewTransitionName: "sally" }}>
        <div className={s.lens}>
          <div className={s.film}>
            <Image data-uncovered="" className={s.beauty} src={beauty} alt="A painted-wood model of Sally Mander's with the roof lifted off, standing on the page under a reading lamp: the café with its teal counter, two baristas in red aprons and caps, and menu boards on the right, a dining room with tables and pantry shelving in the middle, the back office on the left, and a teal delivery truck at the kerb." sizes={SIZES} quality={QUALITY} priority />
            {/* the lamp goes off for "Résumé, running": the set lit only by its own bulbs and the street lamp */}
            <Image className={s.dark} src={dark} alt="" sizes={SIZES} quality={QUALITY} />
            <GuestsLayer world={meta.world} occluders={meta.occluders} state={footfall} width={W} height={H} peg={meta.peg} />
          </div>
        </div>
        {roofState !== "off" && (
          <Image
            data-uncovered=""
            className={`${s.shade} ${move}`}
            src={shade}
            alt=""
            sizes={SIZES}
            quality={QUALITY}
            priority
          />
        )}
        {roofState !== "off" && (
          <Image
            data-uncovered=""
            className={`${s.roof} ${move}`}
            src={roof}
            alt=""
            sizes={SIZES}
            quality={QUALITY}
            priority
            onAnimationEnd={lifted}
          />
        )}
        {/* the lamp, the board and the van stay in front of the roof as it goes up past them */}
        {roofState !== "off" && (
          <>
            <Image data-uncovered="" className={`${s.front} ${s.inShade} ${move}`} src={frontShade} alt="" sizes={SIZES} quality={QUALITY} priority />
            <Image data-uncovered="" className={`${s.front} ${move}`} src={front} alt="" sizes={SIZES} quality={QUALITY} priority />
          </>
        )}
        {/* the set as it stands, roof on and casting the roof's own shadow: the very file the Study's
            zoom flies in, so the page change swaps a picture for the same picture. It is beauty, shade
            and roof composed, so it goes at once as the roof starts up and nothing under it changes. `data-arrives`: the Study's cut-out
            waits for this picture before letting go (app/page.tsx) */}
        {roofState !== "off" && (
          <Image
            data-arrives=""
            className={`${s.closed} ${roofState === "on" ? "" : s.opening}`}
            src={closed}
            alt=""
            sizes={SIZES}
            quality={QUALITY}
            priority
          />
        )}
        {/* The beads: a painted bead per fixture that never moves. Its name is a tooltip that takes no
            pointer, so pointing at a bead can't shift what's under the pointer (the old tags grew into
            cards on hover and slid out from under it, which made hover flicker) */}
        {trail && <Trail {...trail} meta={meta} hot={hot} onHot={onHot} />}
        {built && !trail &&
          FIXTURES.map((f, i) => {
            const n = i + 1;
            // a part not running yet has no bead on the model: the list beside it says what's coming
            if (coming.includes(f.key)) return null;
            const [x, y] = meta.anchors[f.key]!;
            return (
              <button
                key={f.key}
                type="button"
                className={s.bead}
                data-key={f.key}
                data-edge={x / W > 0.72 ? "end" : x / W < 0.2 ? "start" : undefined}
                data-hot={hot === f.key ? "" : undefined}
                style={{ left: pct(x, W), top: pct(y, H) }}
                aria-pressed={picked === f.key}
                aria-label={`${n}. ${f.tech}, ${f.title}`}
                onClick={() => onPick(picked === f.key ? null : f.key)}
                onPointerEnter={() => onHot(f.key)}
                onPointerLeave={() => onHot(null)}
                onFocus={() => onHot(f.key)}
                onBlur={() => onHot(null)}
              >
                <span className={s.beadN} aria-hidden="true">{n}</span>
                <span className={s.tip} aria-hidden="true">
                  <b>{f.tech}</b>
                  <i>{f.title}</i>
                </span>
                {xray && <span className={s.tag} aria-hidden="true">{fileOf(f.key)}</span>}
              </button>
            );
          })}
      </div>
    </div>
  );
}

/** The name of the main file behind a part, without its folders. */
export const fileOf = (k: FixtureKey) => xrayMap[k].code[0]?.path.split("/").pop();

/** Where the back wall's top edge is over `x`, in the render's pixels: it runs straight, corner to corner. */
const wallTop = (x: number) => Math.max(89, 89 + 0.2655 * (x - 1467));

/**
 * An order's way through the model: a numbered bead at each stop, and a line drawn from one to the
 * next as the order gets there. The stop it has reached names what happened and how long it took.
 * The lamp stays on, so the visitor's own guest can be seen walking in underneath.
 */
function Trail({ stops, reached, meta, hot, onHot }: { stops: Stop[]; reached: number; meta: Meta; hot: FixtureKey | null; onHot: (k: FixtureKey | null) => void }) {
  const [W, H] = meta.size;
  const at = (k: string) => meta.anchors[k]!;
  const playing = reached < stops.length;
  return (
    <>
      <svg className={s.trail} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {stops.slice(1).map((stop, i) => {
          const [x0, y0] = at(stops[i]!.key), [x1, y1] = at(stop.key);
          // each leg bows upward a little, like a thread pinned at both ends
          const d = `M${x0} ${y0} Q${(x0 + x1) / 2} ${Math.min(y0, y1) - 60} ${x1} ${y1}`;
          return (
            <g key={stop.key} data-on={i + 1 < reached ? "" : undefined} data-modelled={stop.ms === null ? "" : undefined}>
              <path d={d} pathLength={1} className={s.trailUnder} />
              <path d={d} pathLength={1} className={s.trailLine} />
            </g>
          );
        })}
      </svg>
      {stops.map((stop, i) => {
        const [x, y] = at(stop.key);
        const on = i < reached;
        const lit = playing ? i === reached - 1 : hot === stop.key;
        return (
          <span
            key={stop.key}
            className={`${s.bead} ${s.stop}`}
            data-stop={stop.key}
            data-on={on ? "" : undefined}
            data-hot={lit ? "" : undefined}
            data-edge={x / W > 0.72 ? "end" : undefined}
            style={{ left: pct(x, W), top: pct(y, H), "--over": `${(((y - wallTop(x)) / W) * 100).toFixed(2)}cqw`, "--head": `${((y / W) * 100).toFixed(2)}cqw` } as CSSProperties}
            onPointerEnter={() => onHot(stop.key)}
            onPointerLeave={() => onHot(null)}
            aria-hidden="true"
          >
            <span className={s.beadN}>{i + 1}</span>
            <span className={s.tip}>
              <b>{stop.did}</b>
              <i>{stop.ms === null ? "modelled, not measured" : formatMs(stop.ms)}</i>
            </span>
          </span>
        );
      })}
    </>
  );
}

/** The card a bead (or its line in the list) opens: what the fixture stands for, and its proof. */
export function Card({
  f,
  x,
  claim,
  extra,
  onClose,
}: {
  f: Fixture;
  /** where its fixture sits across the model, 0..1: the notch points there */
  x: number;
  claim: FixtureClaim | undefined;
  extra: React.ReactNode;
  onClose: () => void;
}) {
  const style = { "--x": pct(x, 1) } as CSSProperties;
  return (
    <div className={s.card} style={style} role="dialog" aria-labelledby="fixture-title">
      <button type="button" className={s.close} onClick={onClose} aria-label="Close">×</button>
      <div className={s.cardHead}>
        <p className={`cond ${s.cardTech}`}>
          {String(FIXTURES.indexOf(f) + 1).padStart(2, "0")} · {f.title}
        </p>
        <h3 id="fixture-title">{f.tech}</h3>
      </div>
      <div className={s.cardBody}>
        <p>{f.blurb}</p>
        {extra && <p className={`cond ${s.cardFigure}`}>{extra}</p>}
        {claim?.status === "coming" ? (
          <p className={`cond ${s.cardFigure}`}>Coming · exhibit {String(claim.exhibit).padStart(2, "0")}</p>
        ) : (
          <>
            {claim?.figure && (
              <p className={`cond ${s.cardFigure}`}>
                {claim.figure.label}: <b>{claim.figure.display}</b>
              </p>
            )}
            <ExhibitVisual v={claim?.visual ?? null} compact />
          </>
        )}
        <p className={`cond ${s.cardLinks}`}>
          <Link href={`/office#${f.claim}`}>The proof</Link>
          {f.links?.map((l) => (l.href.startsWith("#") ? <a key={l.href} href={l.href}>{l.label}</a> : <Link key={l.href} href={l.href}>{l.label}</Link>))}
        </p>
      </div>
    </div>
  );
}
