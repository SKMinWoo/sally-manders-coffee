import Link from "next/link";
import { unstable_cache } from "next/cache";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import o from "./order/order.module.css";
import { FIXTURES, type FixtureKey } from "@/components/front/fixtures";
import type { FixtureClaim } from "@/components/front/Model";
import { Room } from "@/components/front/Room";
import { cameFromStudy, ROOF_COOKIE, shouldLiftRoof } from "@/components/front/roof";
import { Drills } from "@/components/drills/Drills";
import { ExampleCheck } from "@/components/shop/GuestCheck";
import { MenuBoard } from "@/components/shop/MenuBoard";
import { HOUSE_ID, MENU_GROUPS } from "@/server/menu";
import { engineering } from "@/server/office";
import { expectedWait, getMenu, getPulse, listFootfall } from "@/server/orders";
import { now, stoppedAt } from "@/server/platform/clock";
import { shopDb } from "@/server/platform/db/client";
import { FOOTFALL_WINDOW_MS } from "@/server/api/v1";
import { getBehind, getYesterday } from "@/server/reporting";
import { getBoard, inProse, lineOf } from "@/server/board";
import { PORTFOLIO } from "@/lib/site";
import { formatCheckDate, weekdayOf } from "@/lib/time";
import { QUIET, replayOf } from "@/lib/replay";
import { clock, LEAD_METRICS, METRICS, versus, WEEKDAYS } from "./behind/metrics";
import s from "./page.module.css";
import { arriveScript } from "./arrive";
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
  const [menu, pulse, report, soFar, guests, h, jar, work] = await Promise.all([
    getMenu(),
    getPulse(),
    getEngineering(),
    getBehind(),
    listFootfall(await shopDb(), new Date(at.getTime() - FOOTFALL_WINDOW_MS), at),
    headers(),
    cookies(),
    getBoard(),
  ]);
  const line = lineOf(work);
  // before the morning gets going there is nothing to read yet, so the numbers are yesterday's, and say so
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

  // the résumé claims, and how many run: the count leads the page, as it leads the résumé page
  const proof = { running: report.claims.filter((c) => c.status === "running").length, total: report.claims.length };

  // act 1: the résumé, running, and the café that is its demo
  const shop = (
    <>
      <div>
        <p className={`cond ${s.kicker}`}>Alex Kim, software engineer · my GM résumé, running</p>
        <h1 className={`block shade ${s.headline}`}>
          Sally Mander&rsquo;s <span className="script">a coffee shop that runs on real software</span>
        </h1>
      </div>
      <div className={s.lede}>
        <p>
          I built this café to show my work from General Motors running: {proof.running} of {proof.total} résumé claims
          are live here, each linked to its code and tests. Order a coffee and follow it from the till to Postgres,
          or <a href="#break-it">try to break it</a>.
        </p>
        <p className={s.cta}>
          <Link href="/office">See the proof</Link>
          <Link href="/order" data-order-cta="">Order ahead</Link>
          <span className={`cond ${s.pretend}`}>Simulated café: orders are free</span>
        </p>
        {line && (
          // a slip off the board, clipped under the buttons: what the manager is working on, in pen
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
        )}
      </div>
    </>
  );

  // act 2: three of today's figures, each against the same weekday last week at the same hour
  const weekday = WEEKDAYS[weekdayOf(day.date)]!;
  const numbers = (
    <>
      <div>
        <p className={`cond ${s.kicker}`}>{early ? `Yesterday, the whole day · today has just begun` : `Today so far · as of ${clock(day.hour, day.minute)}`}</p>
        <h2 className={`block shade ${s.headline}`}>
          The numbers <span className="script">a simulated day, counted from Postgres</span>
        </h2>
      </div>
      <div className={s.lede}>
        <dl className={s.figs}>
          {LEAD_METRICS.map((k) => {
            const m = METRICS[k];
            const v = m.value(day.today);
            return (
              <div key={k}>
                <dt>{m.label}</dt>
                <dd className={s.fig}>{v === null ? "—" : m.format(v)}</dd>
                <dd className={s.vs}>{versus(k, v, m.value(day.lastWeek), weekday)}</dd>
              </div>
            );
          })}
        </dl>
        <p className={`cond ${s.more}`}>
          <Link href="/behind">All the numbers &rarr;</Link>
          <span>the hour by hour, the top sellers, the morning brief and a sales export</span>
        </p>
      </div>
    </>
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
        numbers={numbers}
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
        proof={proof}
        menuCount={menu.length}
        // the order drawer: the board, and (as on the order page) the wait for 0..50 items at this minute's load
        order={{
          menu,
          groups: MENU_GROUPS,
          houseId: HOUSE_ID,
          date: formatCheckDate(pulse.date),
          waits: Array.from({ length: 51 }, (_, n) => (n ? expectedWait(n, pulse.load, pulse.pace) : 0)),
        }}
      />

      <Drills />

      <MenuBoard menu={menu} groups={MENU_GROUPS} houseId={HOUSE_ID} />
      <section className={s.checkrow} aria-labelledby="rail-title">
        <div>
          <p className="cond" style={{ color: "var(--teal)" }}>Your order</p>
          <h2 id="rail-title" className={`script ${s.title}`}>On the rail</h2>
          <p className={s.copy}>
            Your check goes up on the rail behind the counter the moment you order, and comes down when your
            drink does. The rail is how the shop keeps time. The Barton Springs salamander lives in the springs
            of one Austin creek and nowhere else.
          </p>
          <p className={`cond ${s.sample}`}>A sample check: the ticket number and the wait are today&rsquo;s</p>
          <Link href="/order" className={o.go} style={{ display: "inline-block", marginTop: 22 }}>Order ahead</Link>
        </div>
        <ExampleCheck menu={menu} pulse={pulse} />
      </section>
    </main>
  );
}
