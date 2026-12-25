import { test } from "node:test";
import assert from "node:assert/strict";
import { highlight } from "./highlight";

const kinds = (line: string, lang: "ts" | "yaml") => highlight(line, lang).filter((t) => t.kind !== "plain").map((t) => [t.kind, t.text]);

test("TypeScript: keywords, strings, numbers, calls and comments", () => {
  assert.deepEqual(kinds('const x = await time("store", 12); // twelve "tries"', "ts"), [
    ["keyword", "const"], ["keyword", "await"], ["call", "time"], ["string", '"store"'], ["number", "12"], ["comment", '// twelve "tries"'],
  ]);
});

test("a keyword inside a string or a longer name is not a keyword", () => {
  assert.deepEqual(kinds('constant = "for all of it"', "ts"), [["string", '"for all of it"']]);
});

test("YAML: keys and comments, and a # inside a word is neither", () => {
  assert.deepEqual(kinds("- name: Tests # all of them", "yaml"), [["keyword", "name"], ["comment", "# all of them"]]);
  assert.deepEqual(kinds("run: npm audit --audit-level=high#1", "yaml"), [["keyword", "run"]]);
});

test("the pieces always add up to the line", () => {
  for (const line of ["", "   ", "it's an odd 'line", "<form action={action}>", " * a doc comment", "a / b * c"]) {
    for (const lang of ["ts", "yaml"] as const) assert.equal(highlight(line, lang).map((t) => t.text).join(""), line);
  }
});
