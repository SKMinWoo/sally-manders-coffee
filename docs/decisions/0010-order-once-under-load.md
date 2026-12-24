# 10. An order goes on the rail once, and the limits hold in a burst

Date: 2026-12-24 · Status: accepted

## Context

A reviewer reading the ordering code found that a double tap, or a retry after a lost answer, put
two orders on the rail, and that the visitor limits were read in one query and enforced before
another: twenty requests in flight together all read "none yet" and all passed. The page is about
to invite visitors to try exactly that.

Production talks to Neon over HTTP, one statement at a time. There is no session to hold a lock in
and no interactive transaction to wrap the read and the write.

## Decision

- **A request key.** The browser makes a UUID for each check and sends it with every try. A unique
  constraint on `orders.request_key` lets one order have it; a second request with the same key gets
  the first order back, and the same key on a different check is refused.
- **The ticket is the lock.** The limits, the newest ticket and the request key are read in one
  statement (`readRail`). The insert then reaches for the next ticket, and (day, ticket) is unique,
  so of the requests that read the same state only one can write. The rest read again and see it.
  After twelve tries a request is told to try again rather than kept waiting.
- **One statement writes the order.** The order and its lines go in with a single `WITH … INSERT`,
  so a failure can't leave an order with no lines.
- **The order reports its own timings.** Each step is timed as it runs and returned with the
  result, which is what "Follow it" on the home page shows. The wait for the drink is modelled, and
  is labelled as modelled.
- **The drills use the same function.** "Try to break it" calls `placeVisitorOrder` with the real
  limits against the real tables. A run is dated to a random day before 2000, which gives it its own
  tickets and limits; `placedBy()` leaves those days out of every figure, and they are deleted ten
  minutes later. Drills have a limit of their own.

## Consequences

- A burst costs retries: twenty orders at the same instant take up to twelve rounds of two queries.
  That is fine for a shop that takes at most 300 visitor orders a day.
- The migration (`drizzle/0005_request_key.sql`) only adds a nullable column and a constraint, so
  the running version keeps working while it is applied. It has to be applied before this code is live.
- `orders` holds a few rows that are not orders. Anything new that counts orders must go through
  `placedBy()`.
