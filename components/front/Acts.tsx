import type { ReactNode } from "react";
import s from "./front.module.css";

/** The shop in four acts: what it is, one order going through it, what keeps it running, and its parts. */
export const ACTS = ["The shop", "One order", "The four jobs", "Under the hood"] as const;
export const [SHOP, ORDER, JOBS, PARTS] = [0, 1, 2, 3] as const;

/**
 * The band over the model: four numbered tabs, and the words of the act on show. Wide, the acts share
 * one place and the ones not on show are inert, so the keyboard and screen readers meet only the act in
 * view; the tabs reach the others. Narrower, the acts are ordinary sections under the stuck model, each
 * with its own paper in it.
 */
export function Acts({ act, wide, go, words, papers }: {
  act: number;
  wide: boolean;
  go: (i: number) => void;
  /** each act's words, in order */
  words: readonly ReactNode[];
  /** each act's paper, when it belongs in the act rather than beside the model */
  papers: readonly ReactNode[] | null;
}) {
  return (
    <div className={s.band}>
      <nav className={s.tabs} aria-label="The shop in four parts">
        {ACTS.map((title, i) => (
          <button key={title} type="button" aria-current={act === i ? "step" : undefined} onClick={() => go(i)}>
            <span className={s.tabN} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            {title}
          </button>
        ))}
      </nav>
      <div className={s.acts}>
        {ACTS.map((title, i) => (
          <div key={title} className={s.act} data-act={i} data-on={act === i ? "" : undefined} inert={wide && act !== i}>
            {words[i]}
            {/* the server can't know the width, so it renders this copy and the one beside the model;
                CSS shows the right one from the first paint, and the other goes once the width is known */}
            {papers && <div className={s.inAct}>{papers[i]}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
