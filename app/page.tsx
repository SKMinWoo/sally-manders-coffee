import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { FIXTURES, type FixtureKey } from "@/components/front/fixtures";
import type { FixtureClaim } from "@/components/front/Model";
import { Room } from "@/components/front/Room";
import { cameFromStudy, ROOF_COOKIE, shouldLiftRoof } from "@/components/front/roof";
import { HowItsBuilt } from "@/components/how/HowItsBuilt";
import { StackBoard } from "@/components/how/StackBoard";
import { jobFigures } from "@/components/how/stages";
import { BackLink } from "@/components/shop/BackLink";
import { engineering } from "@/server/office";
import { getMenu, listFootfall } from "@/server/orders";
import { now, stoppedAt } from "@/server/platform/clock";
import { shopDb } from "@/server/platform/db/client";
import { FOOTFALL_WINDOW_MS } from "@/server/api/v1";
import { getBehind, getYesterday } from "@/server/reporting";
import { getBoard, inProse, lineOf } from "@/server/board";
import { PORTFOLIO, REPO, sourceUrl } from "@/lib/site";
import { formatCheckDate } from "@/lib/time";
import { QUIET, replayOf } from "@/lib/replay";
import front from "@/components/front/front.module.css";
import s from "./page.module.css";
import { arriveScript } from "./arrive";

/** What a shared link or a search result says, before anyone sees the page. */
export const metadata: Metadata = {
  title: { absolute: "Alex Kim, full-stack software engineer · Sally Mander's" },
  description:
    "A coffee shop website that really takes orders, designed, built, tested and kept running by Alex Kim, full-stack software engineer. The café is pretend, the software is real.",
};

/** What can be ordered from the first screen: one of each kind, all with short names. */
const CHOICES = ["latte", "matcha", "kolache"];

/** Under this many orders a day so far says nothing: about the first hour the bar is open. */
const EARLY = 12;

/** Set when the shop is served under a path (the portfolio's dev server proxies it at /shop). */
const BASE = process.env.NEXT_PUBLIC_SHOP_BASE ?? "";

// the back office's report, a minute stale at most, so the home page doesn't run its queries per visit
const getEngineering = unstable_cache(async () => engineering(await shopDb(), now()), ["engineering", stoppedAt()], { revalidate: 60 });

export default async function Shop() {
  await connection(); // rendered per request (from one-minute caches), never at build, which has no database
  const at = now();
  const frozen = stoppedAt() !== "";
  const [menu, report, soFar, guests, h, jar, work] = await Promise.all([
    getMenu(),
    getEngineering(),
    getBehind(),
    listFootfall(await shopDb(), new Date(at.getTime() - FOOTFALL_WINDOW_MS), at),
    headers(),
    cookies(),
    getBoard(),
  ]);
  const line = lineOf(work);
  // before the morning gets going there is nothing to read yet, so the charts are yesterday's, and say so
  const early = soFar.today.orders < EARLY;
  const day = early ? await getYesterday() : soFar;

  // a quiet street (the small hours) replays the last day's busiest quarter hour, labelled as one,
  // rather than leaving the model empty
  const toOrder = (g: (typeof guests)[number]) => ({ placedAt: g.placedAt.getTime(), readyAt: g.readyAt.getTime(), items: g.items, source: g.source });
  const live = frozen ? [] : guests.map(toOrder);
  const replay = frozen || live.length >= QUIET
    ? null
    : replayOf(live.length, (await listFootfall(await shopDb(), new Date(at.getTime() - 24 * 3_600_000), at)).map(toOrder), at.getTime());

  const lift = shouldLiftRoof({
    fromStudy: cameFromStudy(h.get("referer"), h.get("host"), BASE, PORTFOLIO),
    seenThisSession: jar.has(ROOF_COOKIE),
  });

  // each fixture's back-office card: whether it runs yet, and the figure the plate shows
  const claims: Partial<Record<FixtureKey, FixtureClaim>> = {};
  for (const f of FIXTURES) {
    const c = report.claims.find((x) => x.id === f.claim);
    if (!c) continue;
    const fig = f.figure === undefined ? undefined : c.figures[f.figure];
    claims[f.key] = { status: c.status, exhibit: c.exhibit, figure: fig ? { label: fig.label, display: fig.display } : null, visual: c.visual };
  }

  // the résumé claims, and how many run: the count leads the last act, as it leads the résumé page
  const proof = { running: report.claims.filter((c) => c.status === "running").length, total: report.claims.length };

  // The words of the acts that say the same thing to everyone. The second act's are the order's own
  // (components/journey). First, who built this and what it shows, before anything about coffee, in words
  // that need no software behind them: a recruiter gives the page a glance, and may not be an engineer.
  const shop = (
    <>
      <div>
        <p className={`cond ${s.kicker}`}>Alex Kim, full-stack software engineer</p>
        <h1 className={`block shade ${s.headline}`}>
          I build and run whole websites <span className="script">this coffee shop is one of them</span>
        </h1>
      </div>
      <div className={s.lede}>
        <p>
          The café is pretend, but the website really works. I built every part of it, I test every change, and I keep
          it running. I build with Claude Code as my pair: I set the rules, review every change and own what ships.
          Order something and watch your order go through.
        </p>
        <p className={s.cta}>
          <Link href="/order" data-go="1">Follow one order</Link>
          <a className={s.plain} href={`https://github.com/${REPO}`}>The code on GitHub</a>
        </p>
      </div>
    </>
  );
  const jobs = (
    <>
      <div>
        <p className={`cond ${front.actKicker}`}>Behind every order</p>
        <h2 className={`block shade ${front.actTitle}`}>
          Four jobs, one person <span className="script">what it takes to run a website</span>
        </h2>
      </div>
      <div>
        <p className={front.actLede}>
          Anyone can put up a page. This one also has to take orders, stay correct when it changes, and be there tomorrow.{" "}
          {early
            ? "The charts show yesterday’s sales, because today has just begun."
            : "The charts are today’s sales as they come in: most orders are pretend, and yours is counted too."}
        </p>
        <p className={`cond ${front.actLinks}`}>
          <Link href="/behind">All the numbers</Link>
        </p>
      </div>
    </>
  );
  const parts = (
    <>
      <div>
        <p className={`cond ${front.actKicker}`}>For engineers</p>
        <h2 className={`block shade ${front.actTitle}`}>
          Under the hood <span className="script">my résumé, running</span>
        </h2>
      </div>
      <div>
        <p className={front.actLede}>
          <b>{proof.running} of the {proof.total}</b> things my résumé says I can do are working in this shop right now.
          It is one app in separate parts, and <a href={sourceUrl("eslint-rules/boundaries.mjs")}>an automatic check</a> keeps
          them from tangling. Pick a letter to see what it does.
        </p>
        <p className={`cond ${front.actLinks}`}>
          <Link href="/office">See the proof</Link>
          <Link href="/docs">Read the API</Link>
          <a href="#how-page">See the code</a>
        </p>
      </div>
    </>
  );

  // the walkthrough's last layer: a slip off the board with what the manager is working on, in pen
  const slip = line && (
    <div className={s.slip}>
      <p className={s.slipLine}>
        {line.kind === "trying" && <>Testing <b>{inProse(line.name)}</b><span className={s.slipDay}>, day {line.day} of {line.of}</span></>}
        {line.kind === "planned" && <>From {formatCheckDate(line.startsOn)} the simulation tests <b>{inProse(line.name)}</b></>}
        {line.kind === "kept" && <>The newest change kept: <b>{inProse(line.name)}</b>, since {formatCheckDate(line.since)}</>}
      </p>
      <p className={s.slipFoot}>
        {line.kind === "trying" && (
          <span className={s.slipDays} aria-hidden="true">
            {Array.from({ length: line.of }, (_, i) => (
              <i key={i} className={i < line.day ? s.slipDone : undefined} />
            ))}
            <span className={s.slipCount}>day {line.day} of {line.of}</span>
          </span>
        )}
        <Link href="/board">See the work &rarr;</Link>
      </p>
    </div>
  );

  return (
    <main>
      {lift && <script dangerouslySetInnerHTML={{ __html: arriveScript(BASE) }} />}
      {/* arriving from the Study, the first frame waits until the model's frame is parsed, so the set
          always has somewhere to land (React hoists this into <head>; without `blocking` it's ignored) */}
      {lift && <link rel="expect" href="#sally-model" {...{ blocking: "render" }} />}
      {/* a stopped clock is for tests and screenshots: no guests mid-stride and no roof mid-lift */}
      <Room
        shop={shop}
        jobs={jobs}
        parts={parts}
        board={<StackBoard figures={jobFigures(report.claims)} base={BASE} frozen={frozen} />}
        choices={CHOICES.flatMap((id) => menu.find((m) => m.id === id) ?? []).map(({ id, name, priceCents }) => ({ id, name, priceCents }))}
        figures={{
          hours: day.hours,
          lastWeekHours: day.lastWeekHours,
          top: day.top.map(({ name, qty }) => ({ name, qty })),
          wait: { p50: day.today.waitP50, p95: day.today.waitP95 },
          lastWeekWait: { p50: day.lastWeek.waitP50, p95: day.lastWeek.waitP95 },
          asOf: soFar.asOf,
          yesterday: early,
        }}
        lift={lift && !frozen}
        initial={replay ? [...live, ...replay.orders] : live}
        replay={replay ? { from: replay.from, until: replay.until } : undefined}
        asOf={at.getTime()}
        frozen={frozen}
        base={BASE}
        claims={claims}
        menuCount={menu.length}
      />

      <HowItsBuilt claims={report.claims} base={BASE} frozen={frozen} work={slip} />

      <section className={s.end} aria-labelledby="end-title">
        <h2 id="end-title" className="script">That&rsquo;s the whole shop</h2>
        <p>One person designed it, built it, tests it and keeps it running. The rest of my work is on my résumé.</p>
        <p className={s.cta}>
          <BackLink>Back to my résumé</BackLink>
          <Link href="/order">Order from the whole menu</Link>
        </p>
      </section>
    </main>
  );
}
