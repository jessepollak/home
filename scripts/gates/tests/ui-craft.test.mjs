import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { cssCraftFindings } from "../ui-craft-css.mjs";
import {
  BASELINE_PATH,
  countUiCraft,
  evaluateUiCraftBudget,
  repositoryUiCraftFiles,
  scriptCraftFindings,
  shrinkBudget,
} from "../ui-craft.mjs";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const rulesOf = (findings) => findings.map((f) => f.rule);

test("script rules flag transition-all, zero scale, ease-in, 100vh without dvh, small mobile input text, and ungated arbitrary hover", () => {
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div className="transition-all hover:transition-[all]" />;')),
    ["no-transition-all", "no-transition-all"],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div className="transition-colors" style={{ transition: "opacity 150ms ease-out" }} />;')),
    [],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div style={{ transition: "all 150ms ease-out" }} />;')),
    ["no-transition-all"],
  );

  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div className="scale-0 scale-x-0 scale-y-[0] [transform:scale(0)]" />;')),
    ["no-zero-scale", "no-zero-scale", "no-zero-scale", "no-zero-scale"],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div className="scale-95" style={{ transform: "scale(0.95)" }} />;')),
    [],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div style={{ transform: "scaleY(0)", scale: 0 }} />;')),
    ["no-zero-scale", "no-zero-scale"],
  );

  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div className="ease-in ease-[ease-in] ease-in-out ease-out data-leave:ease-in" />;')),
    ["no-ease-in", "no-ease-in"],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <Transition leave="ease-in" enter="ease-in" />;')),
    ["no-ease-in"],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div style={{ transitionTimingFunction: "ease-in", animation: "fade 200ms ease-in-out" }} />;')),
    ["no-ease-in"],
  );

  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div className="min-h-screen h-[calc(100vh-4rem)]" />;')),
    ["require-dynamic-viewport-height", "require-dynamic-viewport-height"],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div className={cn("min-h-screen", "supports-[min-height:100dvh]:min-h-dvh")} />;')),
    [],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = ({ ok }: { ok: boolean }) => <div className={ok ? "min-h-screen supports-[min-height:100dvh]:min-h-dvh" : "min-h-screen"} />;')),
    ["require-dynamic-viewport-height"],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div style={{ minHeight: CSS.supports("min-height: 100dvh") ? "100dvh" : "100vh" }} />;')),
    [],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div style={{ height: "100vh" }} />;')),
    ["require-dynamic-viewport-height"],
  );

  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <input className="text-sm text-[14px]" />;')),
    ["no-small-input-text", "no-small-input-text"],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <Input className="text-base md:text-sm" />;')),
    [],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <input type="checkbox" className="text-xs" />;')),
    [],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <input readOnly className="text-xs" />;')),
    [],
  );
  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <input style={{ fontSize: "14px" }} />;')),
    ["no-small-input-text"],
  );

  assert.deepEqual(
    rulesOf(scriptCraftFindings("apps/web/a.tsx", 'export const A = () => <div className="[&>a:hover]:text-primary hover:bg-muted [@media(hover:hover)]:[&>a:hover]:underline" />;')),
    ["require-arbitrary-hover-media"],
  );
});

test("CSS rules flag transition all, scale(0), ease-in, unmatched 100vh, small mobile input font, and bare :hover", () => {
  assert.deepEqual(
    rulesOf(cssCraftFindings("apps/web/a.css", ".a { transition: all 150ms ease-in; transform: scale(0); }")),
    ["css-no-transition-all", "css-no-ease-in", "css-no-zero-scale"],
  );
  assert.deepEqual(
    rulesOf(cssCraftFindings("apps/web/a.css", ".a { transition: opacity 150ms ease-in-out; transform: scale(0.96); }")),
    [],
  );
  assert.deepEqual(
    rulesOf(cssCraftFindings("apps/web/a.css", ".page { min-height: 100vh; }")),
    ["css-require-dynamic-viewport-height"],
  );
  assert.deepEqual(
    rulesOf(cssCraftFindings("apps/web/a.css", ".page { min-height: 100vh; min-height: 100dvh; }")),
    [],
  );
  assert.deepEqual(
    rulesOf(cssCraftFindings("apps/web/a.css", ".page { min-height: 100vh; } @supports (min-height: 100dvh) { .page { min-height: 100dvh; } }")),
    [],
  );
  assert.deepEqual(
    rulesOf(cssCraftFindings("apps/web/a.css", "a:hover { color: red; } @media (hover: hover) { b:hover { color: blue; } }")),
    ["css-require-hover-media"],
  );
  assert.deepEqual(
    rulesOf(cssCraftFindings("apps/web/a.css", "@custom-variant hover (&:hover);")),
    ["css-require-hover-media"],
  );
  assert.deepEqual(
    rulesOf(cssCraftFindings("apps/web/a.css", "input { font-size: 14px; } input[type='checkbox'] { font-size: 12px; } @media (min-width: 768px) { input { font-size: 14px; } }")),
    ["css-no-small-input-text"],
  );
});

test("ratchet rejects increases and stale entries and shrinks cleanly", () => {
  const files = [{ path: "apps/web/a.tsx", content: 'export const A = () => <div className="min-h-screen" />;' }];
  const exact = { files: countUiCraft(files) };
  assert.deepEqual(evaluateUiCraftBudget({ files, budget: exact }), { invalid: [], increases: [], stale: [] });
  assert.equal(evaluateUiCraftBudget({ files, budget: { files: {} } }).increases.length, 1);
  const oversized = { files: { "apps/web/a.tsx": { "require-dynamic-viewport-height": 2 } } };
  assert.equal(evaluateUiCraftBudget({ files, budget: oversized }).stale.length, 1);
  assert.deepEqual(shrinkBudget({ files, budget: oversized }), exact);
});

test("repository matches committed UI-craft baseline", () => {
  const baselineFile = path.join(root, BASELINE_PATH);
  assert.ok(existsSync(baselineFile), `Missing ${BASELINE_PATH}`);
  const budget = JSON.parse(readFileSync(baselineFile, "utf8"));
  const result = evaluateUiCraftBudget({ files: repositoryUiCraftFiles(root), budget });
  assert.deepEqual(result, { invalid: [], increases: [], stale: [] });
});
