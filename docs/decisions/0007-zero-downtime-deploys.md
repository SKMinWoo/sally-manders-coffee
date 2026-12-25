# 7. Main goes live by itself; every deploy is watched, and every migration only expands

Date: 2026-11-16, reworked 2026-12-24 · Status: accepted

## Context

Exhibit 11 stands in for GM's monthly patch testing for zero-downtime releases. The shop deploys the
way Vercel does by default: a push to main builds and goes live by itself. A merge to main waits for
the release gate first.

Vercel already gets one thing right. A new build gets the domain only once it is ready, and the
switch is atomic, so the old build serves every request until then. Two things it can't know:

- **The database.** A deploy has two halves, the schema and the code, and they can't change at the
  same instant. Whichever goes first, for a while one runs against the other.
- **What a visitor saw.** Vercel reports a build as ready, not that nobody was cut off.

## Decision

**The schema goes first, and it may only grow.** `scripts/ci/expand-only.mjs` refuses any migration
that drops, renames, retypes or tightens something the live code relies on. A unit test runs it over
`drizzle/` on every pull request. A contraction ships in two deploys: the code stops using the thing,
then a later migration removes it, on a line marked `-- contract-ok: <why>`.

**Every deploy is watched from outside** (`.github/workflows/deploy.yml`, on each push to main):

1. `/api/v1/health` names the commit it was built from. `scripts/deploy/watch.mjs` asks it once a
   second from the push until a minute after it answers with the new commit. A request that fails or
   takes over 10 s counts as dropped, and the longest wait between two good answers is kept.
2. Then every page and read endpoint of the live site must answer 200 with the shop's page or JSON.
3. The figure is posted to `/office` as the `deploy` kind, good or bad.

**Uptime** is probed once an hour from GitHub's runners (`.github/workflows/uptime.yml`). Down means
no good answer from health twice, 20 s apart. Health reads the database, so a site cut off from Neon
is down too. A health that answers "degraded" is not down: it means the daily job missed.
Once a day the report counts the last 30 days of probe runs from GitHub's record
(`scripts/ci/uptime.mjs`), not from the site's own: a site that was down can't fail to record it. A
probe GitHub dropped or cancelled counts as neither up nor down.

Health used to say "degraded" every night from midnight in Austin until the job ran at about 3 am, since
tomorrow had turned over and wasn't written yet. The probe goes by the status code, so it would not have
raised an alarm, but the home page told visitors the shop "needs a look". Tomorrow now counts as due only
once the job has had its hour.

## Staying free

The shop has to stay on free plans, and running out would take it down until the next month.

| | Free each month | This uses |
| --- | --- | --- |
| Neon compute | 100 CU-hours a project | about 15: an hourly wake of 0.25 CU for some five minutes |
| GitHub Actions | no limit for a public repository | an hourly probe of a few seconds, and one watch per push |
| Vercel | one build per push, as before | a few hundred requests per deploy, 24 a day for the probe |

A five-minute probe would keep the database awake around the clock: about 180 CU-hours, well over.

## The version that drove the deploy

The first version took deploys away from Vercel: main's own were switched off, and a job ran the
migrations and then called a deploy hook. It was never merged. It needed the production database's
URL and a deploy key held in GitHub, and until both were set nothing would have reached production at
all. What it added over this was the migrations running by themselves, and that isn't worth those two
risks for a shop with one migration a month.

If a merge that passes on its branch should ever fail on main, Vercel's Deployment Checks can hold the
domain until a named GitHub check is green. That is a project setting, not code, and needs no key.

## Consequences

- Migrations are still applied by hand, before the merge that needs them (`npm run db:migrate`).
  Expand-only is what makes that safe to do early. Forgetting one isn't caught until the new code asks
  for what isn't there.
- A failed smoke test fails the job and is posted, but nothing rolls back on its own. Vercel's
  instant rollback in the dashboard is the way back.
- Two pushes close together cancel the first one's watch, since Vercel may never serve that commit.
- Uptime is seen from one place, at most once an hour, so a shorter outage can fall between probes.
  GitHub also delays scheduled runs at busy times, and turns schedules off in a public repository
  after 60 days without activity.
