import { Ping } from "./Ping";
import { JOBS, type JobKey } from "./stages";
import s from "./how.module.css";

/**
 * The third act's paper: the four jobs on the board the menu was on, each with a sentence anyone can
 * follow and a figure from the site as it runs. Each line leads to the code that does the job.
 */
export function StackBoard({ figures, base, frozen }: { figures: Partial<Record<JobKey, string>>; base: string; frozen: boolean }) {
  return (
    <div className={s.board}>
      <p className={`script ${s.boardTitle}`}>I do all of it</p>
      <ol className={s.chalk} aria-label="The four jobs">
        {JOBS.map((j) => (
          <li key={j.key}>
            <a href={`#how-${j.code}`}>
              <b>{j.name}</b>
              {/* dots lead to a figure, so a job with none yet has no dots */}
              {j.key === "running" || figures[j.key] ? <i aria-hidden="true" /> : <span />}
              <span className={s.chalkFigure}>{j.key === "running" ? <Ping base={base} frozen={frozen} /> : figures[j.key]}</span>
              <span className={s.chalkSay}>{j.say}</span>
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}
