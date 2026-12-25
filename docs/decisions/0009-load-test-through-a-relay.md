# 9. The load test keeps the production driver, and reaches its database through a small relay

Date: 2026-11-15, the relay 2026-12-24 · Status: accepted

## Context

Exhibit 3 stands in for GM's nightly JMeter suite, whose findings cut p95 latency. The shop's load
test has to be able to find the same kind of thing, and it must never run against production: Neon's
free compute is metered by the hour, Vercel's free plan has limits of its own, and production is what
visitors see.

So it runs in CI, against the built app on `next start` and a throwaway Postgres seeded with a month
of simulated days. The catch is the driver. In production the app talks to Neon over HTTP
(`@neondatabase/serverless`, `drizzle-orm/neon-http`): every query is its own HTTPS request. A plain
Postgres doesn't speak that.

Four ways were weighed:

- **A second driver** (`pg` and `drizzle-orm/node-postgres`) used only under load. Pooled TCP
  connections would hide the per-query round trip, which is exactly the cost an extra query adds in
  production.
- **PGlite**, which the browser tests use. It is one connection in WebAssembly, so under twenty
  visitors the P95 would mostly measure the queue in front of it.
- **Neon's own proxy in front of the container**, from the community image that Neon's
  local-development guide points to. Tried first; see below.
- **A relay of our own** that speaks the one HTTP call the driver makes.

## What stood in the way

| CI run | Setup | Requests a second | Errors |
| --- | --- | ---: | ---: |
| 43810056969, Nov 15 | as shipped | 11.5 | 0 of 2,091 |
| 43814199719, Nov 15 | as shipped | 11.4 | 4 |
| 45672403824, Nov 25 | pooling for every client | 5.8 | 52 of 1,051 |
| 51711603729, Dec 24 | the relay, below | 99.6 | 0 of 17,891 |

In the first three even the health check queued for seconds, while the cached pages stayed under 75 ms. At
that release the proxy pools HTTP connections only for a client that sends `Neon-Pool-Opt-In`, and
the driver never does, so every query opened and closed its own Postgres connection until Postgres
refused more (`sorry, too many clients already`). Forcing the pool on made it no faster and failed
one request in twenty. The image also builds the proxy without `--release`. The runs measured the
test rig, not the shop.

## Decision

The relay, `scripts/load/neon-relay.mjs`: about seventy lines that take the driver's
`POST /sql { query, params }`, run it on a pool of twenty connections (`pg`, a dev dependency), and
answer in Neon's shape with every value still in Postgres's text form. A refused query comes back as
the same error with the same code. Its tests drive it with the shop's own driver. With it the run holds its
pace of 100 a second, the health check's P95 is 26 ms where it was seven seconds, and Postgres holds
twenty connections of the hundred it allows.

The app finds it by name: a `DATABASE_URL` whose host is `db.localtest.me` (public DNS for
127.0.0.1) sends queries to `http://db.localtest.me:4444/sql` (`localNeonEndpoint()` in
`server/platform/db/client.ts`). Any other host, and anything on Vercel, keeps the driver's own
endpoint. `scripts/load/prepare.ts` refuses to seed any other host.

JMeter 5.6.3 comes from Apache's archive, checked against its SHA-512. The plan (`load/shop.jmx`)
reads the pages and API endpoints a visitor or another program would, with a week's sales export in
one visit of twenty. Twenty visitors each ask for the next page as soon as the last one answers, for
three minutes, held to at most 100 requests a second between them. The card shows the rate actually
reached, so a saturated run reads as one.

The figure is posted to `/office` from main, by its own job, with the per-endpoint P95s charted on
the card. JMeter's HTML report is kept with each run as the artifact `load-report`, in place of a
dashboard, which would need an account.

## Consequences

- The numbers are CI's, not production's: a runner and a container on one machine, with no network
  between the app and the database. They rank the endpoints and show what a change does; they are
  not the latency a visitor sees.
- `next start` has no CDN, so the API's `s-maxage` caching doesn't apply and every API request
  reaches the database. The pages' own `unstable_cache` does apply.
- The plan only reads. Ordering is a server action, which JMeter can't call without the build's
  action IDs.
- The relay is a stand-in. It has no TLS, no authentication and none of Neon's own limits, so a
  problem in those would not show here. It refuses the driver's batches, which the shop doesn't use.
- It is not a gate. A slow run is posted as slow.
