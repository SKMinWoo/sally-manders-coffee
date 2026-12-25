// Writes components/how/snippets.json, the code the home page shows for each layer of the stack. The
// snippets are cut from the files that run, never typed out again: PARTS names the first and last line
// of each cut by what the line says, so a cut survives lines being added above it, and a cut whose
// line has gone stops the script instead of showing the wrong code.
//
// `npm run snippets` rewrites it; app/how/how.test.ts fails when it no longer matches the code.

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * One rule, "the same check twice is one order", in each layer: where it is, the cuts that show it,
 * and the line to look at (`mark`), which the page picks out for a reader who only skims.
 */
export const PARTS = {
  page: {
    path: "app/order/RailCheck.tsx",
    mark: 'key.current = crypto.randomUUID',
    cuts: [
      ['const key = useRef("")', "}, [payload]);"],
      ["<form action={action}", "<form action={action}"],
      ['<input type="hidden" name="lines"', "</button>"],
    ],
  },
  server: {
    path: "server/orders/place.ts",
    mark: 'if (rail.already) return',
    cuts: [
      ["for (let attempt = 1;", "if (rail.already) return"],
      ['const stored = await time("store"', "    });"],
    ],
  },
  data: {
    path: "server/platform/db/schema.ts",
    mark: 'unique("orders_request_key")',
    cuts: [
      ['export const orders = pgTable("orders"', 'export const orders = pgTable("orders"'],
      ["requestKey: text(),", 'unique("orders_request_key")'],
      ['check("orders_ready_after_placed"', "]);"],
    ],
  },
  tests: {
    path: "server/orders/place.test.ts",
    mark: '(r) => r.publicId)).size, 1)',
    cuts: [['test("the same check sent twice with its key is one order', "});"]],
  },
  release: {
    path: ".github/workflows/ci.yml",
    mark: 'run: npm run test:ci',
    cuts: [["- name: No high-severity holes in shipped packages", "run: npm run test:ci"]],
  },
  upkeep: {
    path: "server/api/v1.ts",
    mark: 'status: simulatorAhead',
    cuts: [["export async function health(", "}"]],
  },
};

/** The cut's lines, from the first that says `from` to the next (or the same) that says `to`. */
function cut(path, lines, [from, to]) {
  const start = lines.findIndex((l) => l.includes(from));
  if (start < 0) throw new Error(`${path} has no line saying ${from}`);
  // a closing line ("}", "});") is matched whole, or the first brace inside the cut would end it
  const closes = (l) => (/^\s*[\])}]+;?$/.test(to) ? l === to : l.includes(to));
  const end = lines.findIndex((l, i) => i >= start && closes(l));
  if (end < 0) throw new Error(`${path} has no line saying ${to} after line ${start + 1}`);
  return { start: start + 1, end: end + 1, text: lines.slice(start, end + 1) };
}

export function build() {
  return Object.fromEntries(
    Object.entries(PARTS).map(([key, { path, mark, cuts }]) => {
      const lines = readFileSync(path, "utf8").replace(/\r\n/g, "\n").split("\n");
      const got = cuts.map((c) => cut(path, lines, c));
      const marked = got.flatMap((c) => c.text.flatMap((l, i) => (l.includes(mark) ? [c.start + i] : [])));
      if (marked.length !== 1) throw new Error(`${path} should say ${mark} once in what is shown, not ${marked.length} times`);
      // the cuts keep their indents against each other, less what they all share
      const indent = Math.min(...got.flatMap((c) => c.text).filter((l) => l.trim()).map((l) => /^ */.exec(l)[0].length));
      return [key, { path, mark: marked[0], cuts: got.map(({ start, end, text }) => ({ start, end, code: text.map((l) => l.slice(indent)).join("\n") })) }];
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  writeFileSync("components/how/snippets.json", `${JSON.stringify(build(), null, 1)}\n`);
  console.log("wrote components/how/snippets.json");
}
