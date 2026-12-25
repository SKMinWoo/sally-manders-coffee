// The brief's evals, by hand:
//
//   npm run eval:brief                  grade the recorded mornings; no key, no network
//   npm run eval:brief -- --ask         put the same days to the model again, and grade what it writes
//   npm run eval:brief -- --ask --days 5
//
// --ask needs GEMINI_API_KEY (GEMINI_MODEL picks another model) and makes one request a day graded,
// 24 in all, spaced to stay inside the free tier's pace. They come out of the same daily quota the
// live shop's brief uses, and on a key with billing on they are charged, so CI never runs this.
// Every draft, kept or turned back, is written to .eval/ to read afterwards.

import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { CHECKS, DEFAULT_MODEL, draftBrief, flaws, guard, LABELS, parts, type BriefFigure, type Check } from "@/server/brief";
import mornings from "@/evals/brief/mornings.json";
import { MENU } from "@/server/menu";

const PACE_MS = 5_000; // twelve a minute

type Morning = { day: string; draft?: string; refused?: string; figures: Record<string, string> };
type Row = { day: string; draft: string | null; refused: string | null; failed: string | null; flaws: Check[]; reads: string };

const ITEMS = MENU.map((m) => m.name);
const figuresOf = (m: Morning): BriefFigure[] =>
  Object.entries(m.figures).map(([key, display]) => ({ key, display, label: LABELS[key as keyof typeof LABELS], source: "" }));

/** What came of one draft: turned back by the guard, or kept and graded. */
function grade(m: Morning, text: string): Row {
  const figures = figuresOf(m);
  const v = guard(text, new Set(Object.keys(m.figures)));
  if (!v.ok) return { day: m.day, draft: text, refused: v.reason, failed: null, flaws: [], reads: "" };
  const reads = parts(v.body, figures).map((p) => (typeof p === "string" ? p : p.display)).join("");
  return { day: m.day, draft: text, refused: null, failed: null, flaws: flaws(v.body, figures, ITEMS), reads };
}

async function ask(days: Morning[], key: string, model: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (const [i, m] of days.entries()) {
    if (i) await new Promise((r) => setTimeout(r, PACE_MS));
    const d = await draftBrief(figuresOf(m), { key, model });
    // no answer isn't a bad answer: it's counted apart and left out of the score
    rows.push(d.ok ? grade(m, d.text) : { day: m.day, draft: null, refused: null, failed: d.reason, flaws: [], reads: "" });
    const r = rows.at(-1)!;
    console.log(`${r.day}  ${r.failed ? `no answer: ${r.failed}` : r.refused ? `turned back: ${r.refused}` : r.flaws.join(", ") || "clean"}`);
  }
  return rows;
}

function report(title: string, rows: Row[]): void {
  const answered = rows.filter((r) => !r.failed);
  const kept = answered.filter((r) => !r.refused);
  console.log(`\n${title}`);
  console.log(`  asked ${rows.length}, answered ${answered.length}, turned back by the guard ${answered.length - kept.length}`);
  console.log(`  kept ${kept.length}, of which ${kept.filter((r) => !r.flaws.length).length} pass every quality check`);
  for (const c of Object.keys(CHECKS) as Check[]) console.log(`  ${String(kept.filter((r) => r.flaws.includes(c)).length).padStart(4)}  ${c}: ${CHECKS[c]}`);
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { ask: { type: "boolean", default: false }, days: { type: "string" } } });
  const limit = values.days === undefined ? mornings.length : Number(values.days);
  if (!Number.isInteger(limit) || limit < 1) throw new Error(`--days must be a whole number, 1 or more, not "${values.days}"`);
  const days = (mornings as unknown as Morning[]).slice(-limit);

  // the drafts the guard turned back weren't stored, only its reason, so those three can't be graded
  report(
    "Recorded, 30 Nov to 23 Dec 2026 (gemini-flash-lite-latest)",
    days.map((m) => (m.draft ? grade(m, m.draft) : { day: m.day, draft: null, refused: m.refused ?? "", failed: null, flaws: [], reads: "" })),
  );
  if (!values.ask) return;

  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("--ask needs GEMINI_API_KEY");
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  console.log(`\nAsking ${model} for ${days.length} briefs`);
  const rows = await ask(days, key, model);
  report(`Asked again, ${model}`, rows);
  mkdirSync(".eval", { recursive: true });
  const file = `.eval/brief-${model}-${new Date().toISOString().slice(0, 16).replace(":", "")}.json`;
  writeFileSync(file, JSON.stringify(rows, null, 2));
  console.log(`\nEvery draft is in ${file}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
