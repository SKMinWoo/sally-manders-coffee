"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { StageKey } from "./stages";
import s from "./how.module.css";

export type Step = { key: StageKey; name: string; tech: string; panel: ReactNode };

/**
 * The walkthrough's list and the layer that is open. One set of markup for both layouts: wide, the
 * layers are a list on the left and the open one fills the right; narrower, each opens under its own
 * name. It lies in a fold most readers leave shut; a link to `#how-data` opens the fold at that layer.
 */
export function Walk({ steps }: { steps: Step[] }) {
  const [open, setOpen] = useState<StageKey>(steps[0]!.key);
  const list = useRef<HTMLOListElement>(null);
  // where the pressed name stood on the screen: narrower, the layer that closes may be above it, and
  // without this the page would slide up under the reader's finger
  const held = useRef<{ el: HTMLElement; top: number } | null>(null);

  const show = (key: StageKey) => {
    const el = list.current?.querySelector<HTMLElement>(`[data-stage="${key}"]`);
    held.current = el ? { el, top: el.getBoundingClientRect().top } : null;
    bound.current = null;
    setOpen(key);
  };
  // where a link leads. The layers above it may have closed since the page scrolled there
  const bound = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const h = held.current, to = bound.current;
    held.current = bound.current = null;
    if (to) to.scrollIntoView();
    else if (h) scrollBy({ top: h.el.getBoundingClientRect().top - h.top, behavior: "instant" });
  }, [open]);

  useEffect(() => {
    const follow = (hash: string) => {
      const step = [...(list.current?.querySelectorAll<HTMLElement>("[data-stage]") ?? [])].find((b) => `#how-${b.dataset.stage}` === hash);
      const to = step && document.getElementById(hash.slice(1));
      if (!to) return;
      const fold = step.closest("details");
      if (fold) fold.open = true;
      bound.current = to;
      setOpen(step.dataset.stage as StageKey);
      // the layer may be the open one already, and then nothing above runs
      to.scrollIntoView();
    };
    const onHash = () => follow(location.hash);
    // a press is followed as well as the hash: a second press on the same link changes no hash
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#how-"]');
      if (a) follow(a.hash);
    };
    onHash();
    addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => {
      removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <ol ref={list} className={s.steps}>
      {steps.map((x, i) => (
        <li key={x.key}>
          <span id={`how-${x.key}`} className={s.anchor} aria-hidden="true" />
          <h3 className={s.step}>
            <button type="button" data-stage={x.key} aria-expanded={open === x.key} aria-controls={`how-${x.key}-panel`} onClick={() => show(x.key)}>
              <span className={s.stepN} aria-hidden="true">{i + 1}</span>
              <span className={s.stepName}>{x.name}</span>
              <span className={s.stepTech}>{x.tech}</span>
            </button>
          </h3>
          <div id={`how-${x.key}-panel`} className={s.panel} data-open={open === x.key ? "" : undefined}>
            {x.panel}
          </div>
        </li>
      ))}
    </ol>
  );
}
