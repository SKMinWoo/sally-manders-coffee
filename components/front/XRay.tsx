"use client";

import { useEffect, useState } from "react";
import { speeds, type Speed, type Speeds } from "@/app/xray/actions";
import { sourceUrl } from "@/lib/site";
import { FIXTURES, type FixtureKey } from "./fixtures";
import { formatMs } from "./journey";
import type { FixtureClaim } from "./Model";
import xray from "./xray.json";
import s from "./front.module.css";

const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", second: "2-digit" });

/**
 * The X-ray view's list: for each part of the model, the file that does its work, the tests that
 * cover it (both counted from the code: scripts/xray.mjs) and how fast it is, timed as the switch is
 * flipped. A part with no speed of its own, or not built yet, says that.
 */
export function XRay({ base, claims, hot, onHot, onPick, className }: {
  base: string;
  claims: Partial<Record<FixtureKey, FixtureClaim>>;
  hot: FixtureKey | null;
  onHot: (k: FixtureKey | null) => void;
  onPick: (k: FixtureKey) => void;
  className?: string;
}) {
  const [measured, setMeasured] = useState<Speeds | null | "waiting">("waiting");
  const [door, setDoor] = useState<Speed | null>(null);
  useEffect(() => {
    let gone = false;
    void speeds().then((r) => !gone && setMeasured(r), () => !gone && setMeasured(null));
    // the front door's is timed from out here, as anyone calling the API would meet it
    const from = performance.now();
    fetch(`${base}/api/v1/health`, { cache: "no-store" }).then(
      (r) => !gone && r.ok && setDoor({ ms: performance.now() - from, what: "from your browser" }),
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [base]);

  const speedOf = (k: FixtureKey): Speed | null =>
    k === "door" ? door : measured && measured !== "waiting" ? ((measured.parts as Partial<Record<FixtureKey, Speed>>)[k] ?? null) : null;

  return (
    <section className={`${s.xray} ${className ?? ""}`} aria-label="X-ray: the code behind each part">
      <p className={`script ${s.xrayTitle}`}>X-ray</p>
      <p className={s.xrayLede}>The file behind each part, the tests that cover it, and its speed just now.</p>
      <ul>
        {FIXTURES.map((f, i) => {
          const { code, tests } = xray[f.key];
          const coming = claims[f.key]?.status === "coming" || !code.length;
          const count = tests.reduce((n, t) => n + t.count, 0);
          const speed = speedOf(f.key);
          return (
            <li key={f.key} data-hot={hot === f.key ? "" : undefined} data-coming={coming ? "" : undefined} onPointerEnter={() => onHot(f.key)} onPointerLeave={() => onHot(null)}>
              <span className={s.n} data-coming={coming ? "" : undefined} aria-hidden="true">{i + 1}</span>
              <span className={s.xrayPart}>
                {coming ? <b>{f.tech}</b> : <button type="button" onClick={() => onPick(f.key)} onFocus={() => onHot(f.key)} onBlur={() => onHot(null)}>{f.tech}</button>}
                {coming ? (
                  <small>not built yet</small>
                ) : (
                  <small>
                    <a href={sourceUrl(code[0]!.path)} title={code[0]!.path}>{code[0]!.path.split("/").pop()}</a> · {code[0]!.lines} lines ·{" "}
                    <a href={sourceUrl(tests[0]!.path)} title={tests.map((t) => `${t.path}: ${t.count}`).join("\n")}>{count} tests</a>
                  </small>
                )}
              </span>
              {speed && (
                <span className={s.stopMs}>
                  {formatMs(speed.ms)}
                  <i>{speed.what}</i>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className={s.stopsNote}>
        {measured === "waiting" ? "Timing the reads…" : measured === null ? "The reads couldn’t be timed just now." : `Timed at ${timeFmt.format(measured.at).toLowerCase()} in Austin.`}{" "}
        A test counts if it imports the part’s code or drives it in a browser.
      </p>
    </section>
  );
}
