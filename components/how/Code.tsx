import { highlight } from "@/lib/highlight";
import { REPO, sourceUrl } from "@/lib/site";
import snippets from "./snippets.json";
import type { StageKey } from "./stages";
import s from "./how.module.css";

/**
 * One layer's code: cut from the file that runs (scripts/snippets.mjs), numbered as it is there, with
 * the line to look at picked out and a link to it on GitHub at the commit this page was built from.
 * Coloured on the server, so none of it costs the browser a script.
 */
export function Code({ of }: { of: StageKey }) {
  const { path, mark, cuts } = snippets[of];
  const lang = path.endsWith(".yml") ? "yaml" : "ts";
  const first = cuts[0]!.start, last = cuts[cuts.length - 1]!.end;
  return (
    <figure className={s.code}>
      <figcaption>
        <span>{path}</span>
        <a href={`${sourceUrl(path)}#L${first}-L${last}`} aria-label={`${path} on GitHub`}>
          On GitHub &rarr;
        </a>
      </figcaption>
      <pre tabIndex={0} aria-label={`Code from ${REPO}, ${path}`}>
        <code>
          {cuts.map((c, k) => (
            <span key={c.start} className={s.cut} data-after={k ? "" : undefined}>
              {c.code.split("\n").map((line, i) => {
                const no = c.start + i, indent = /^ */.exec(line)![0].length;
                return (
                  // a long line wraps under itself, a step in from where it starts, on any width of screen
                  <span key={no} className={s.line} data-mark={no === mark ? "" : undefined} style={{ "--in": `${indent}ch` } as React.CSSProperties}>
                    <span className={s.no} aria-hidden="true">{no}</span>
                    <span className={s.src}>
                      {highlight(line.slice(indent), lang).map((t, j) => (t.kind === "plain" ? t.text : <span key={j} className={s[t.kind]}>{t.text}</span>))}
                      {"\n"}
                    </span>
                  </span>
                );
              })}
            </span>
          ))}
        </code>
      </pre>
    </figure>
  );
}
