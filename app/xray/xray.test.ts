import { test } from "node:test";
import assert from "node:assert/strict";
import { FIXTURES } from "@/components/front/fixtures";
import xray from "@/components/front/xray.json";
import { build } from "@/scripts/xray.mjs";

test("the X-ray view's files, line counts and tests are the code's own (npm run xray)", () => {
  assert.deepEqual(xray, build(), "components/front/xray.json is stale: run `npm run xray`");
  assert.deepEqual(Object.keys(xray).sort(), FIXTURES.map((f) => f.key).sort());
});
