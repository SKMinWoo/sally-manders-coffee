import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { neon, neonConfig } from "@neondatabase/serverless";
import { relay } from "./neon-relay.mjs";

// The shop's own driver on one side, a stand-in for the pool on the other: what the driver makes of
// the relay's answers is what the app under load gets.

const URL_ = "postgres://u:p@db.localtest.me:5432/main";
const asked = [];
let answer = () => ({ command: "SELECT", rowCount: 0, fields: [], rows: [] });
const server = relay({ query: async (q) => (asked.push(q), answer(q)) });

before(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  neonConfig.fetchEndpoint = `http://127.0.0.1:${server.address().port}/sql`;
});
after(() => server.close());

const field = (name, dataTypeID) => ({ name, dataTypeID, tableID: 0, columnID: 0, dataTypeSize: -1, dataTypeModifier: -1, format: "text" });

test("the driver reads the relay's rows as Neon's: numbers, booleans, dates and nulls in their own types", async () => {
  answer = () => ({
    command: "SELECT",
    rowCount: 1,
    fields: [field("n", 23), field("open", 16), field("at", 1184), field("note", 25)],
    rows: [["42", "t", "2026-11-13 19:30:00+00", null]],
  });
  const rows = await neon(URL_)`select ${7} as n`;
  assert.deepEqual(rows, [{ n: 42, open: true, at: new Date("2026-11-13T19:30:00Z"), note: null }]);
  const q = asked.at(-1);
  assert.equal(q.text, "select $1 as n");
  assert.deepEqual(q.values, ["7"]);
  assert.equal(q.types.getTypeParser(23)("42"), "42", "values cross the relay as Postgres wrote them");
});

test("a refusal by Postgres reaches the app as the same error, code and constraint included", async () => {
  answer = () => {
    throw Object.assign(new Error('duplicate key value violates unique constraint "orders_ticket"'), { severity: "ERROR", code: "23505", constraint: "orders_ticket" });
  };
  await assert.rejects(neon(URL_)`insert`, (e) => e.code === "23505" && e.constraint === "orders_ticket" && /duplicate key/.test(e.message));
});

test("a database that can't be reached is a server error, not a refused query", async () => {
  answer = () => {
    throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
  };
  await assert.rejects(neon(URL_)`select 1`, /HTTP status 502/);
});

test("what the shop never sends is refused out loud: a batch, a bad body, another path", async () => {
  const sql = neon(URL_);
  await assert.rejects(sql.transaction([sql`select 1`, sql`select 2`]), /HTTP status 501/);
  const base = neonConfig.fetchEndpoint;
  assert.equal((await fetch(base, { method: "POST", body: "select 1" })).status, 400);
  assert.equal((await fetch(base)).status, 404);
  assert.equal((await fetch(base.replace("/sql", "/"), { method: "POST", body: "{}" })).status, 404);
});
