// Writes components/front/xray.json, what the home page's X-ray view says about each part of the
// model: the file that does its work, how long it is, and the tests that cover it. FILES says which
// file stands behind which part; everything counted is counted here, from the files themselves:
// a unit test covers a part when it imports one of its files (straight, or by name through a
// module's index), and the browser suites named beside it have their tests counted.
//
// `npm run xray` rewrites it; app/xray/xray.test.ts fails when it no longer matches the code.

import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Each part's files, the main one first, and the browser suites that drive it. None: not built yet. */
export const FILES = {
  door: { code: ["server/api/v1.ts", "server/api/openapi.ts"], ui: ["e2e/docs.spec.ts"] },
  boards: { code: ["server/menu/repository.ts"], ui: ["e2e/order.spec.ts"] },
  till: { code: ["server/orders/place.ts", "server/orders/drill.ts"], ui: ["e2e/order.spec.ts", "e2e/journey.spec.ts"] },
  scanner: { code: ["lib/code128.ts"], ui: ["e2e/barcode.spec.ts"] },
  rail: { code: ["server/orders/wait.ts", "server/orders/repository.ts"], ui: ["e2e/order.spec.ts"] },
  machine: { code: ["eslint-rules/boundaries.mjs"], ui: [] },
  desk: { code: ["server/brief/guard.ts", "server/brief/write.ts"], ui: ["e2e/behind.spec.ts"] },
  cabinet: { code: ["server/reporting/export/xlsx.ts", "server/reporting/export/sales.ts"], ui: ["e2e/behind.spec.ts"] },
  certificate: { code: [".github/workflows/ci.yml"], ui: ["e2e/visual.spec.ts"] },
  pantry: { code: ["server/platform/db/schema.ts", "server/platform/db/client.ts"], ui: [] },
  clock: { code: [".github/workflows/uptime.yml", "scripts/ci/uptime.mjs", "scripts/deploy/watch.mjs", "scripts/ci/expand-only.mjs"], ui: [] },
  van: { code: ["deploy/chart/templates/shop.yaml", "deploy/argocd/application.yaml", "Dockerfile", "scripts/ci/cluster-facts.mjs"], ui: [] },
  dining: { code: ["load/shop.jmx", "scripts/ci/load-facts.mjs", "scripts/load/neon-relay.mjs"], ui: [] },
};

const read = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const testsIn = (f) => read(f).match(/^\s*test\(/gm)?.length ?? 0;
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));

/** The file an import lands on, or null for a package. */
function land(from, spec) {
  const at = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(from), spec) : null;
  if (at === null) return null;
  return [at, `${at}.ts`, `${at}.tsx`, `${at}/index.ts`].find((p) => /\.\w+$/.test(p) && existsSync(p)) ?? null;
}
const names = (list) => list.split(",").map((n) => n.trim().replace(/^type /, "").split(" as ")[0]).filter(Boolean);
const links = (f) => [...read(f).matchAll(/^(?:import|export)\s+([^;]*?)\s+from\s+"([^"]+)"/gm)].map(([, what, spec]) => ({
  names: names(/\{([^}]*)\}/.exec(what)?.[1] ?? ""), to: land(f, spec),
}));

/** Every file a test reaches: what it imports, and for a module's index, where each name it took lives. */
function reaches(test) {
  const out = new Set();
  for (const l of links(test)) {
    if (!l.to) continue;
    out.add(l.to);
    if (l.to.endsWith("/index.ts")) for (const x of links(l.to)) if (x.to && x.names.some((n) => l.names.includes(n))) out.add(x.to);
  }
  return out;
}

export function build() {
  const units = ["app", "lib", "scripts", "server"].flatMap(walk).filter((f) => /\.test\.(ts|mjs)$/.test(f)).sort();
  const reach = new Map(units.map((t) => [t, reaches(t)]));
  return Object.fromEntries(
    Object.entries(FILES).map(([key, { code, ui }]) => {
      const covering = [...units.filter((t) => code.some((c) => reach.get(t).has(c))), ...ui];
      return [key, {
        code: code.map((f) => ({ path: f, lines: read(f).trimEnd().split("\n").length })),
        tests: covering.map((f) => ({ path: f, count: testsIn(f) })),
      }];
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  writeFileSync("components/front/xray.json", `${JSON.stringify(build(), null, 1)}\n`);
  console.log("wrote components/front/xray.json");
}
