// Stands where Neon's HTTP endpoint stands in production, for the load test (docs/decisions/0009).
// @neondatabase/serverless sends every query as its own POST of { query, params } and expects
// Postgres's answer as JSON, each value still in Postgres's text form. This answers that from a plain
// Postgres over a small pool, so the app under load keeps its production driver and pays a round trip
// for every query. It listens on this machine only
// unless RELAY_HOST says otherwise, as the cluster's does (deploy/chart/templates/relay.yaml), and
// knows one database: the one it was started on.
//   PG_URL=postgres://postgres:postgres@127.0.0.1:5432/main node scripts/load/neon-relay.mjs

import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

/** Values stay as Postgres wrote them: the driver at the other end does the parsing. */
const RAW = { getTypeParser: () => (text) => text };

/** What the driver copies onto its own error, by these names, from a 400. */
const ERROR_FIELDS = ["severity", "code", "detail", "hint", "position", "internalPosition", "internalQuery", "where", "schema", "table", "column", "dataType", "constraint", "file", "line", "routine"];

/** Postgres's result in the shape Neon answers with. */
export const neonResult = (r) => ({
  command: r.command,
  rowCount: r.rowCount,
  rowAsArray: true,
  fields: r.fields.map(({ name, tableID, columnID, dataTypeID, dataTypeSize, dataTypeModifier, format }) => ({ name, tableID, columnID, dataTypeID, dataTypeSize, dataTypeModifier, format })),
  rows: r.rows,
});

/** The status and body for a query that failed: 400 when Postgres refused it, 502 when it was never reached. */
export function neonError(err) {
  const refused = typeof err.code === "string" && /^[0-9A-Z]{5}$/.test(err.code) && !!err.severity;
  if (!refused) return { status: 502, body: { message: err.message } };
  return { status: 400, body: { message: err.message, ...Object.fromEntries(ERROR_FIELDS.filter((k) => err[k] !== undefined).map((k) => [k, err[k]])) } };
}

/** The relay over a `pg` pool (or anything with its query()). */
export function relay(pool) {
  return createServer(async (req, res) => {
    const answer = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.method !== "POST" || req.url !== "/sql") return answer(404, { message: "POST /sql is all there is here" });
    let ask;
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      ask = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return answer(400, { message: "The body is not JSON" });
    }
    // the driver's sql.transaction() sends { queries }; the shop never uses it, so say so rather than half do it
    if (typeof ask.query !== "string") return answer(501, { message: "This relay answers one query at a time" });
    try {
      // "extended", as Neon does it: one statement, its values always apart from its text
      answer(200, neonResult(await pool.query({ text: ask.query, values: ask.params ?? [], rowMode: "array", types: RAW, queryMode: "extended" })));
    } catch (err) {
      const { status, body } = neonError(err);
      console.error(`${status} ${err.code ?? ""} ${err.message}`);
      answer(status, body);
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { default: pg } = await import("pg");
  const max = Number(process.env.RELAY_CONNECTIONS ?? 20), port = Number(process.env.RELAY_PORT ?? 4444);
  const host = process.env.RELAY_HOST || "127.0.0.1";
  const pool = new pg.Pool({ connectionString: process.env.PG_URL, max });
  pool.on("error", (err) => console.error(`an idle connection dropped: ${err.message}`));
  relay(pool).listen(port, host, () => console.log(`Relaying ${host}:${port}/sql over up to ${max} connections`));
}
