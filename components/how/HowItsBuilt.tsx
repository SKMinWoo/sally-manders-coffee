import Link from "next/link";
import type { ReactNode } from "react";
import { ExhibitVisual } from "@/components/office/ExhibitVisual";
import type { ClaimReport } from "@/server/office";
import { Code } from "./Code";
import { Ping } from "./Ping";
import { STAGES, stageFigures, type StageFigure } from "./stages";
import { Walk } from "./Walk";
import s from "./how.module.css";

const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" });

/** Where a figure came from: counted as the page was made, or measured by a CI run, which it links to. */
function Source({ f }: { f: StageFigure }) {
  if (f.from.source === "live") return <>Counted in Postgres just now</>;
  const on = dayFmt.format(new Date(f.from.measuredAt));
  return f.from.runUrl ? <a href={f.from.runUrl}>Measured by CI on main, {on}</a> : <>Measured by CI on main, {on}</>;
}

/**
 * Under the story, folded away, the same site for an engineer: one rule, "the same check twice is one
 * order", followed through every layer in the code that keeps it.
 */
export function HowItsBuilt({ claims, base, frozen, work }: {
  claims: ClaimReport[];
  base: string;
  frozen: boolean;
  /** what is being changed this week, for the last layer */
  work: ReactNode;
}) {
  const layers = stageFigures(claims);
  return (
    <section id="how" className={s.how} aria-label="The code behind it">
      <details className={s.fold}>
        <summary>
          <b>For engineers: the code behind it</b>
          <span>One rule, followed through all six layers of the stack</span>
        </summary>
        <p className={s.lede}>
          A double tap on the order button should never make two orders. Here is what each layer does about it, in the
          code that is running now, with that layer&rsquo;s latest measurement.
        </p>
        <Walk
          steps={STAGES.map((x) => {
            const fig = layers[x.key];
            return {
              key: x.key,
              name: x.name,
              tech: x.tech,
              panel: (
                <>
                  <p className={s.panelTitle}>{x.title}</p>
                  <p className={s.say}>{x.say}</p>
                  <Code of={x.key} />
                  <div className={s.proof}>
                    <div>
                      {x.key === "upkeep" && (
                        <p className={s.figure}>
                          <Ping base={base} frozen={frozen} as="engineer" />
                        </p>
                      )}
                      {fig && (
                        <p className={s.figure}>
                          {fig.long}
                          <small>
                            <Source f={fig} />
                          </small>
                        </p>
                      )}
                    </div>
                    {x.claim && <ExhibitVisual compact v={claims.find((c) => c.id === x.claim)?.visual ?? null} />}
                  </div>
                  {x.key === "upkeep" && work}
                </>
              ),
            };
          })}
        />
        <p className={`cond ${s.foot}`}>
          <Link href="/office">Every figure, with its source</Link>
          <Link href="/docs">The API</Link>
        </p>
      </details>
    </section>
  );
}
