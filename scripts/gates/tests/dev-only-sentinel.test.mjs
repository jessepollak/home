import assert from "node:assert/strict";
import test from "node:test";
import {
  DEV_ONLY_SENTINEL,
  devOnlySentinelFindings,
  runDevOnlySentinel,
} from "../dev-only-sentinel.mjs";

test("dev-only sentinel flags occurrences with path and line number", () => {
  const sample = [
    { path: "apps/web/clean.ts", content: "export const ok = true;\n" },
    { path: "apps/web/bad.ts", content: `const x = 1;\n// ${DEV_ONLY_SENTINEL}\n` },
  ];
  assert.deepEqual(devOnlySentinelFindings(sample), ["apps/web/bad.ts:2"]);
});

test("repository has no dev-only scaffolding markers", () => {
  assert.deepEqual(runDevOnlySentinel(), []);
});
