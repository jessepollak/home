import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GIT } from "./git-command.mjs";
import {
  HEIGHT_PROPERTY,
  cssCraftFindings,
  dynamicHeight,
  equivalentCssValue,
  hasEaseIn,
  isHoverMedia,
  isHoverSelector,
  isSmallFont,
  scalesToZero,
  supportsDvh,
  transitionsAll,
} from "./ui-craft-css.mjs";

const ts = createRequire(new URL("../../apps/web/package.json", import.meta.url))("typescript");
const root = fileURLToPath(new URL("../..", import.meta.url));
export const BASELINE_PATH = "scripts/gates/ui-craft-baseline.json";
const baselinePath = path.join(root, BASELINE_PATH);

export const UI_CRAFT_RULES = Object.freeze([
  "no-transition-all",
  "no-zero-scale",
  "no-ease-in",
  "require-dynamic-viewport-height",
  "no-small-input-text",
  "require-arbitrary-hover-media",
  "css-no-transition-all",
  "css-no-zero-scale",
  "css-no-ease-in",
  "css-require-dynamic-viewport-height",
  "css-no-small-input-text",
  "css-require-hover-media",
]);

const VALID_RULES = new Set(UI_CRAFT_RULES);
const CLASS_HELPER_NAMES = new Set(["cn", "clsx", "classNames", "cx", "twMerge", "cva"]);
const ENTER_CLASS_PROPS = new Set(["enter", "enterFrom", "enterTo"]);
const LEAVE_CLASS_PROPS = new Set(["leave", "leaveFrom", "leaveTo"]);
const LEAVE_VARIANTS = new Set([
  "data-leave",
  "data-[leave]",
  "data-closed",
  "data-[closed]",
  "data-[state=closed]",
  "data-ending-style",
  "data-[ending-style]",
]);
const TEXT_INPUT_TYPES = new Set(["text", "search", "email", "tel", "url", "password", "number"]);
const INPUT_MOBILE_VARIANT =
  /^(?:max-(?:sm|md|lg|xl|2xl|\[[^\]]+\])|focus|focus-visible|focus-within|dark)$/;
const INLINE_HEIGHT_PROPS = new Set([
  "height",
  "minHeight",
  "maxHeight",
  "blockSize",
  "minBlockSize",
  "maxBlockSize",
]);
const INLINE_EASE_PROPS = new Set([
  "transition",
  "transitionTimingFunction",
  "animation",
  "animationTimingFunction",
]);

export function isUiCraftSource(file) {
  if (typeof file !== "string") return false;
  if (!/^apps\/(?:web|site)\//u.test(file)) return false;
  if (file.split("/").some((segment) => segment === "." || segment === ".." || !segment || segment.includes("\\"))) {
    return false;
  }
  if (/\.(?:css)$/u.test(file)) return true;
  if (!/\.(?:js|jsx|mjs|cjs|ts|tsx|mts|cts)$/u.test(file)) return false;
  if (/^apps\/web\/(?:oxlint|scripts)\//u.test(file)) return false;
  if (/(?:^|\/)tests\//u.test(file)) return false;
  if (/\.test\.(?:js|jsx|mjs|cjs|ts|tsx|mts|cts)$/u.test(file)) return false;
  return true;
}

export function repositoryUiCraftFiles(repoRoot = root) {
  const tracked = execFileSync(
    GIT,
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "apps/web", "apps/site"],
    { cwd: repoRoot },
  )
    .toString()
    .split("\0")
    .filter((file) => isUiCraftSource(file))
    .sort();
  const files = [];
  for (const file of tracked) {
    const full = path.join(repoRoot, file);
    let stats;
    try {
      stats = lstatSync(full);
    } catch {
      continue;
    }
    if (!stats.isFile() || stats.isSymbolicLink()) continue;
    files.push({ path: file, content: readFileSync(full, "utf8") });
  }
  return files;
}

function scriptKindFor(file) {
  if (file.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (file.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (file.endsWith(".mts")) return ts.ScriptKind.MTS;
  if (file.endsWith(".cts")) return ts.ScriptKind.CTS;
  if (/\.(?:js|mjs|cjs)$/u.test(file)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

export function parseUtility(token) {
  const parts = [];
  let bracket = 0;
  let paren = 0;
  let start = 0;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === "[") bracket++;
    else if (ch === "]" && bracket > 0) bracket--;
    else if (ch === "(") paren++;
    else if (ch === ")" && paren > 0) paren--;
    else if (ch === ":" && bracket === 0 && paren === 0) {
      parts.push(token.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(token.slice(start));
  const variants = parts.slice(0, -1);
  let utility = parts[parts.length - 1] ?? "";
  let important = false;
  let negative = false;
  if (utility.startsWith("!")) {
    important = true;
    utility = utility.slice(1);
  } else if (utility.endsWith("!")) {
    important = true;
    utility = utility.slice(0, -1);
  }
  if (utility.startsWith("-")) {
    negative = true;
    utility = utility.slice(1);
  }
  return { variants, utility, important, negative };
}

function heightDeclaration(utility) {
  const standard = /^(min-|max-)?h-(screen|dvh|\[(.+)\])$/.exec(utility);
  if (standard) {
    const [, prefix, keyword, value] = standard;
    return {
      prop: `${prefix ?? ""}height`,
      value: value?.replaceAll("_", " ") ?? (keyword === "screen" ? "100vh" : "100dvh"),
    };
  }
  const arbitrary = /^\[([^:]+):(.+)\]$/.exec(utility);
  if (arbitrary && HEIGHT_PROPERTY.test(arbitrary[1])) {
    return { prop: arbitrary[1], value: arbitrary[2].replaceAll("_", " ") };
  }
  return null;
}

function isDvhSupportVariant(variant) {
  const query = /^supports-\[(.+)\]$/.exec(variant)?.[1];
  return Boolean(query && supportsDvh(`(${query.replaceAll("_", " ")})`));
}

function hoverVariant(variant) {
  return /^(?:(?:group|peer)-)?hover(?:\/.+)?$|^\[&:hover\]$/.test(variant);
}

function arbitraryHoverVariant(variant) {
  if (variant === "[&:hover]") return true;
  const selector = /^(?:(?:group|peer|has|not)-)?\[(?!@)(.+)\](?:\/.+)?$/.exec(variant);
  return selector !== null && isHoverSelector(selector[1].replace(/(?<!\\)_/g, " "));
}

function hoverMediaVariant(variant) {
  const query = /^\[@media(.+)\]$/.exec(variant)?.[1];
  return Boolean(query && isHoverMedia(query.replaceAll("_", " ").trim()));
}

function isSmallMobileText(token) {
  const { utility, variants } = parseUtility(token);
  if (!variants.every((variant) => INPUT_MOBILE_VARIANT.test(variant))) return false;
  if (/^text-(?:xs|sm)(?:\/.+)?$/.test(utility)) return true;
  const length = /^text-\[(?:length:)?([^\]]+)\](?:\/.+)?$/.exec(utility);
  return length !== null && isSmallFont(length[1]);
}

function unwrap(node) {
  if (!node) return node;
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return unwrap(node.expression);
  }
  return node;
}

function staticStrings(node, results = []) {
  const current = unwrap(node);
  if (!current) return results;
  if (ts.isStringLiteral(current) || ts.isNoSubstitutionTemplateLiteral(current)) {
    results.push({ node: current, text: current.text });
  } else if (ts.isTemplateExpression(current)) {
    results.push({ node: current.head, text: current.head.text });
    for (const span of current.templateSpans) {
      results.push({ node: span.literal, text: span.literal.text });
    }
  } else if (ts.isConditionalExpression(current)) {
    staticStrings(current.whenTrue, results);
    staticStrings(current.whenFalse, results);
  } else if (ts.isBinaryExpression(current) && current.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
    staticStrings(current.right, results);
  } else if (ts.isBinaryExpression(current) && current.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
    staticStrings(current.left, results);
    staticStrings(current.right, results);
  } else if (ts.isBinaryExpression(current) && current.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) {
    staticStrings(current.left, results);
    staticStrings(current.right, results);
  } else if (ts.isArrayLiteralExpression(current)) {
    for (const el of current.elements) staticStrings(el, results);
  } else if (ts.isJsxExpression(current) && current.expression) {
    staticStrings(current.expression, results);
  }
  return results;
}

function classExpressionSegments(node, results = [], includeObjectValues = false) {
  const current = unwrap(node);
  if (!current) return results;
  if (ts.isStringLiteral(current) || ts.isNoSubstitutionTemplateLiteral(current)) {
    results.push({ node: current, text: current.text });
  } else if (ts.isTemplateExpression(current)) {
    results.push({ node: current.head, text: current.head.text });
    for (const span of current.templateSpans) {
      classExpressionSegments(span.expression, results, includeObjectValues);
      results.push({ node: span.literal, text: span.literal.text });
    }
  } else if (ts.isConditionalExpression(current)) {
    classExpressionSegments(current.whenTrue, results, includeObjectValues);
    classExpressionSegments(current.whenFalse, results, includeObjectValues);
  } else if (
    ts.isBinaryExpression(current) &&
    (current.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      current.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      current.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
  ) {
    if (current.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) {
      classExpressionSegments(current.left, results, includeObjectValues);
    }
    classExpressionSegments(current.right, results, includeObjectValues);
  } else if (ts.isArrayLiteralExpression(current)) {
    for (const el of current.elements) classExpressionSegments(el, results, includeObjectValues);
  } else if (ts.isObjectLiteralExpression(current)) {
    for (const prop of current.properties) {
      if (ts.isPropertyAssignment(prop)) {
        if (includeObjectValues) {
          classExpressionSegments(prop.initializer, results, true);
        } else if (ts.isStringLiteral(prop.name) || ts.isNoSubstitutionTemplateLiteral(prop.name)) {
          results.push({ node: prop.name, text: prop.name.text });
        }
      }
    }
  } else if (ts.isCallExpression(current) && isClassHelperCall(current)) {
    const calleeName = callName(current);
    const isCva = calleeName === "cva";
    for (const [index, arg] of current.arguments.entries()) {
      if (isCva && index === 1 && ts.isObjectLiteralExpression(unwrap(arg))) {
        collectCvaConfigSegments(unwrap(arg), results);
      } else {
        classExpressionSegments(arg, results, false);
      }
    }
  } else if (ts.isJsxExpression(current) && current.expression) {
    classExpressionSegments(current.expression, results, includeObjectValues);
  }
  return results;
}

function collectCvaConfigSegments(configObj, results) {
  for (const prop of configObj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = propertyKeyName(prop.name);
    if (key === "variants") {
      const variantsObj = unwrap(prop.initializer);
      if (variantsObj && ts.isObjectLiteralExpression(variantsObj)) {
        for (const group of variantsObj.properties) {
          if (!ts.isPropertyAssignment(group)) continue;
          const groupObj = unwrap(group.initializer);
          if (groupObj && ts.isObjectLiteralExpression(groupObj)) {
            for (const variant of groupObj.properties) {
              if (ts.isPropertyAssignment(variant)) {
                classExpressionSegments(variant.initializer, results, false);
              }
            }
          }
        }
      }
    } else if (key === "compoundVariants") {
      const arr = unwrap(prop.initializer);
      if (arr && ts.isArrayLiteralExpression(arr)) {
        for (const el of arr.elements) {
          const item = unwrap(el);
          if (item && ts.isObjectLiteralExpression(item)) {
            for (const p of item.properties) {
              if (ts.isPropertyAssignment(p)) {
                const k = propertyKeyName(p.name);
                if (k === "class" || k === "className") {
                  classExpressionSegments(p.initializer, results, false);
                }
              }
            }
          }
        }
      }
    }
  }
}

function callName(node) {
  const expr = unwrap(node.expression);
  if (ts.isIdentifier(expr)) return expr.text;
  return null;
}

function isClassHelperCall(node) {
  const name = callName(node);
  return name !== null && CLASS_HELPER_NAMES.has(name);
}

function propertyKeyName(name) {
  if (!name) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return null;
}

function jsxTagName(tagName) {
  if (ts.isIdentifier(tagName)) return tagName.text;
  if (ts.isPropertyAccessExpression(tagName)) return tagName.getText();
  return null;
}

function isTransitionElementName(name) {
  return name !== null && /^(?:Transition|TransitionChild)(?:\.|$)/.test(name);
}

function isEditableInputElement(opening) {
  const name = jsxTagName(opening.tagName);
  if (name !== "input" && name !== "Input") return false;
  const attrs = opening.attributes.properties;
  const findAttr = (target) =>
    attrs.find((attr) => ts.isJsxAttribute(attr) && attr.name.getText() === target);
  const typeAttr = findAttr("type");
  if (typeAttr) {
    const values = staticStrings(typeAttr.initializer);
    if (values.length !== 1 || !TEXT_INPUT_TYPES.has(values[0].text.toLowerCase())) return false;
  }
  for (const flag of ["readOnly", "disabled"]) {
    const attr = findAttr(flag);
    if (!attr) continue;
    if (!attr.initializer) return false;
    const expr = ts.isJsxExpression(attr.initializer) ? unwrap(attr.initializer.expression) : null;
    if (expr && expr.kind === ts.SyntaxKind.TrueKeyword) return false;
  }
  return true;
}

function staticScalarValues(node, results = []) {
  const current = unwrap(node);
  if (!current) return results;
  if (ts.isStringLiteral(current) || ts.isNoSubstitutionTemplateLiteral(current)) {
    results.push({ node: current, value: current.text });
  } else if (ts.isNumericLiteral(current)) {
    results.push({ node: current, value: Number(current.text) });
  } else if (ts.isConditionalExpression(current)) {
    staticScalarValues(current.whenTrue, results);
    staticScalarValues(current.whenFalse, results);
  } else if (ts.isBinaryExpression(current) && current.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
    staticScalarValues(current.right, results);
  } else if (ts.isBinaryExpression(current) && current.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
    staticScalarValues(current.left, results);
    staticScalarValues(current.right, results);
  }
  return results;
}

function isCssSupportsDvhTest(testNode) {
  const test = unwrap(testNode);
  if (!test || !ts.isCallExpression(test)) return false;
  const callee = unwrap(test.expression);
  if (
    !callee ||
    !ts.isPropertyAccessExpression(callee) ||
    !ts.isIdentifier(callee.expression) ||
    callee.expression.text !== "CSS" ||
    callee.name.text !== "supports"
  ) {
    return false;
  }
  if (!test.arguments.length) return false;
  if (!test.arguments.every((arg) => ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
    return false;
  }
  const query = test.arguments.map((arg) => arg.text).join(":").trim();
  return supportsDvh(query.startsWith("(") ? query : `(${query})`);
}

function inlineVhWithoutOverride(text, valueNode, propAssignment, objectLiteral) {
  const dynamic = dynamicHeight(text);
  if (!dynamic) return false;
  const matchesDynamic = (expr) => {
    const u = unwrap(expr);
    const vals = staticStrings(u);
    return vals.length === 1 && vals[0].node === u && equivalentCssValue(vals[0].text, dynamic);
  };
  let parent = valueNode.parent;
  while (
    parent &&
    (ts.isAsExpression(parent) ||
      ts.isSatisfiesExpression(parent) ||
      ts.isParenthesizedExpression(parent))
  ) {
    parent = parent.parent;
  }
  if (parent && ts.isConditionalExpression(parent) && unwrap(parent.whenFalse) === valueNode) {
    if (isCssSupportsDvhTest(parent.condition) && matchesDynamic(parent.whenTrue)) return false;
  }
  if (!objectLiteral || !propAssignment) return true;
  const key = propertyKeyName(propAssignment.name);
  const props = objectLiteral.properties;
  const idx = props.indexOf(propAssignment);
  if (idx === -1) return true;
  for (let i = props.length - 1; i > idx; i--) {
    const item = props[i];
    if (ts.isPropertyAssignment(item) && propertyKeyName(item.name) === key) {
      return !matchesDynamic(item.initializer);
    }
  }
  return true;
}

function isUngatedScreenHeight(parsed, allTokensInGroup) {
  const declared = heightDeclaration(parsed.utility);
  const dynamic = declared && dynamicHeight(declared.value);
  if (parsed.negative || !dynamic) return false;
  return !allTokensInGroup.some((candidateToken) => {
    const fallback = parseUtility(candidateToken);
    const replacement = heightDeclaration(fallback.utility);
    const guard = fallback.variants.findIndex(isDvhSupportVariant);
    if (
      replacement?.prop !== declared.prop ||
      !equivalentCssValue(replacement.value, dynamic) ||
      fallback.negative ||
      (parsed.important && !fallback.important) ||
      guard === -1
    ) {
      return false;
    }
    const stripped = fallback.variants.filter((_, index) => index !== guard);
    return stripped.join(":") === parsed.variants.join(":");
  });
}

export function scriptCraftFindings(file, content) {
  const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, scriptKindFor(file));
  const findings = [];
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const report = (node, rule, message) => {
    findings.push({ file, rule, line: lineOf(node), message });
  };
  const checkedNodes = new Set();

  function adjacentTokensFor(seg) {
    const tokens = seg.text.split(/\s+/).filter(Boolean);
    const parent = seg.node.parent;
    if (parent && ts.isCallExpression(parent) && isClassHelperCall(parent) && parent.arguments.includes(seg.node)) {
      for (const arg of parent.arguments) {
        if (arg === seg.node) continue;
        if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
          tokens.push(...arg.text.split(/\s+/).filter(Boolean));
        }
      }
    }
    return tokens;
  }

  function inspectClassSegments(segments, { isLeaveContext = false } = {}) {
    for (const seg of segments) {
      if (checkedNodes.has(seg.node)) continue;
      checkedNodes.add(seg.node);
      const tokens = seg.text.split(/\s+/).filter(Boolean);
      const siblingTokens = adjacentTokensFor(seg);
      for (const token of tokens) {
        const parsed = parseUtility(token);
        if (/^(?:transition-all|transition-\[all\]|\[transition-property:all\])$/.test(parsed.utility)) {
          report(seg.node, "no-transition-all", `${token}: Transition specific properties instead of all.`);
        }
        if (/^scale(?:-[xyz])?-(?:0|\[0\])$/.test(parsed.utility)) {
          report(seg.node, "no-zero-scale", `${token}: Avoid scaling to zero.`);
        } else {
          const arbScale = /^\[(transform|scale):(.+)\]$/.exec(parsed.utility);
          if (arbScale && scalesToZero(arbScale[2].replaceAll("_", " "), arbScale[1])) {
            report(seg.node, "no-zero-scale", `${token}: Avoid scaling to zero.`);
          }
        }
        if (
          /^(?:ease-in|ease-\[ease-in\]|\[(?:transition|animation)-timing-function:ease-in\])$/.test(
            parsed.utility,
          ) &&
          !isLeaveContext &&
          !parsed.variants.some((variant) => LEAVE_VARIANTS.has(variant))
        ) {
          report(seg.node, "no-ease-in", `${token}: Avoid ease-in timing for transitions and animations.`);
        }
        if (isUngatedScreenHeight(parsed, siblingTokens)) {
          report(
            seg.node,
            "require-dynamic-viewport-height",
            `${token}: Use dvh, or add a matching dvh override guarded by @supports.`,
          );
        }
        if (
          parsed.variants.some(arbitraryHoverVariant) &&
          !parsed.variants.some((v) => v !== "[&:hover]" && hoverVariant(v)) &&
          !parsed.variants.some(hoverMediaVariant)
        ) {
          report(
            seg.node,
            "require-arbitrary-hover-media",
            `${token}: Guard arbitrary hover selectors with [@media(hover:hover)].`,
          );
        }
      }
    }
  }

  function inspectStyleObject(obj) {
    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const key = propertyKeyName(prop.name);
      if (!key) continue;
      if (key === "transition" || key === "transitionProperty") {
        for (const { node, text } of staticStrings(prop.initializer)) {
          if (transitionsAll(text)) {
            report(node, "no-transition-all", "Transition specific properties instead of all.");
          }
        }
      }
      if (key === "transform" || key === "scale") {
        for (const { node, value } of staticScalarValues(prop.initializer)) {
          if (scalesToZero(String(value), key)) {
            report(node, "no-zero-scale", "Avoid scaling to zero.");
          }
        }
      }
      if (INLINE_EASE_PROPS.has(key)) {
        for (const { node, text } of staticStrings(prop.initializer)) {
          if (hasEaseIn(text)) {
            report(node, "no-ease-in", "Avoid ease-in timing in transitions and animations.");
          }
        }
      }
      if (INLINE_HEIGHT_PROPS.has(key)) {
        for (const { node, text } of staticStrings(prop.initializer)) {
          if (inlineVhWithoutOverride(text, node, prop, obj)) {
            report(
              node,
              "require-dynamic-viewport-height",
              "Use dvh, or add a matching dvh override guarded by @supports.",
            );
          }
        }
      }
    }
  }

  function inspectEditableInput(opening) {
    for (const attr of opening.attributes.properties) {
      if (!ts.isJsxAttribute(attr)) continue;
      const attrName = attr.name.getText();
      if (attrName === "className" && attr.initializer) {
        const segments = classExpressionSegments(attr.initializer);
        for (const seg of segments) {
          for (const token of seg.text.split(/\s+/).filter(Boolean)) {
            if (isSmallMobileText(token)) {
              report(seg.node, "no-small-input-text", `${token}: Use at least 16px for mobile input text.`);
            }
          }
        }
      } else if (attrName === "style" && attr.initializer && ts.isJsxExpression(attr.initializer)) {
        const styleObj = unwrap(attr.initializer.expression);
        if (styleObj && ts.isObjectLiteralExpression(styleObj)) {
          const fontSizeProp = [...styleObj.properties]
            .reverse()
            .find((item) => ts.isPropertyAssignment(item) && propertyKeyName(item.name) === "fontSize");
          if (fontSizeProp && ts.isPropertyAssignment(fontSizeProp)) {
            for (const { node, value } of staticScalarValues(fontSizeProp.initializer)) {
              if (isSmallFont(value)) {
                report(node, "no-small-input-text", "Use at least 16px for mobile input text.");
              }
            }
          }
        }
      }
    }
  }

  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tagName = jsxTagName(node.tagName);
      if (isEditableInputElement(node)) {
        inspectEditableInput(node);
      }
      for (const attr of node.attributes.properties) {
        if (!ts.isJsxAttribute(attr) || !attr.initializer) continue;
        const name = attr.name.getText();
        if (
          name === "className" ||
          name === "class" ||
          (isTransitionElementName(tagName) && (ENTER_CLASS_PROPS.has(name) || LEAVE_CLASS_PROPS.has(name)))
        ) {
          inspectClassSegments(classExpressionSegments(attr.initializer), {
            isLeaveContext: LEAVE_CLASS_PROPS.has(name),
          });
        } else if (name === "style" && ts.isJsxExpression(attr.initializer)) {
          const styleObj = unwrap(attr.initializer.expression);
          if (styleObj && ts.isObjectLiteralExpression(styleObj)) {
            inspectStyleObject(styleObj);
          }
        }
      }
    } else if (ts.isCallExpression(node) && isClassHelperCall(node)) {
      inspectClassSegments(classExpressionSegments(node));
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return findings;
}

export function uiCraftFindings(file, content) {
  if (file.endsWith(".css")) return cssCraftFindings(file, content);
  return scriptCraftFindings(file, content);
}

export function countUiCraft(files) {
  const counts = {};
  for (const { path: file, content } of files) {
    const fileFindings = uiCraftFindings(file, content);
    if (!fileFindings.length) continue;
    const byRule = {};
    for (const finding of fileFindings) {
      byRule[finding.rule] = (byRule[finding.rule] ?? 0) + 1;
    }
    counts[file] = Object.fromEntries(Object.entries(byRule).sort(([a], [b]) => a.localeCompare(b)));
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

export function summarizeCounts(counts) {
  const totals = Object.fromEntries(UI_CRAFT_RULES.map((rule) => [rule, 0]));
  for (const rules of Object.values(counts)) {
    for (const [rule, count] of Object.entries(rules)) {
      totals[rule] = (totals[rule] ?? 0) + count;
    }
  }
  return totals;
}

export function evaluateUiCraftBudget({ files, budget }) {
  const invalid = [];
  const increases = [];
  const stale = [];
  if (!budget || typeof budget !== "object" || Array.isArray(budget)) {
    return { invalid: ["baseline must be a JSON object"], increases, stale };
  }
  const base = budget.files;
  if (!base || typeof base !== "object" || Array.isArray(base)) {
    return { invalid: ["baseline.files must be an object"], increases, stale };
  }
  for (const [file, rules] of Object.entries(base)) {
    if (!isUiCraftSource(file) || !rules || typeof rules !== "object" || Array.isArray(rules) || !Object.keys(rules).length) {
      invalid.push(`${file}: invalid or empty baseline entry`);
      continue;
    }
    for (const [rule, count] of Object.entries(rules)) {
      if (!VALID_RULES.has(rule) || !Number.isSafeInteger(count) || count <= 0) {
        invalid.push(`${file}: invalid baseline entry ${rule}=${count}`);
      }
    }
  }
  const scanned = countUiCraft(files);
  const allFiles = new Set([...Object.keys(base), ...Object.keys(scanned)]);
  for (const file of [...allFiles].sort()) {
    const allowedRules = base[file] ?? {};
    const actualRules = scanned[file] ?? {};
    const rules = new Set([...Object.keys(allowedRules), ...Object.keys(actualRules)]);
    for (const rule of [...rules].sort()) {
      const allowed = Object.hasOwn(allowedRules, rule) ? allowedRules[rule] : 0;
      const actual = Object.hasOwn(actualRules, rule) ? actualRules[rule] : 0;
      if (actual > allowed) {
        increases.push(`${file}: ${rule} ${actual} > ${allowed}`);
      } else if (actual < allowed) {
        stale.push(`${file}: ${rule} ${actual} < ${allowed}; run bun run ui-craft:shrink`);
      }
    }
  }
  return { invalid: invalid.sort(), increases: increases.sort(), stale: stale.sort() };
}

export function shrinkBudget({ files, budget }) {
  const scanned = countUiCraft(files);
  const base = budget?.files ?? {};
  const nextFiles = {};
  for (const file of Object.keys(scanned).sort()) {
    const nextRules = {};
    for (const rule of Object.keys(scanned[file]).sort()) {
      const allowed = Object.hasOwn(base[file] ?? {}, rule) ? base[file][rule] : 0;
      const next = Math.min(allowed, scanned[file][rule]);
      if (next > 0) nextRules[rule] = next;
    }
    if (Object.keys(nextRules).length) nextFiles[file] = nextRules;
  }
  return { files: nextFiles };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const arg = process.argv[2];
  const validArg = arg === undefined || arg === "--shrink" || arg === "--write-baseline";
  if (!validArg || process.argv.length > 3) {
    console.error("usage: node scripts/gates/ui-craft.mjs [--shrink|--write-baseline]");
    process.exitCode = 1;
  } else {
    const files = repositoryUiCraftFiles();
    if (arg === "--write-baseline") {
      const counts = countUiCraft(files);
      writeFileSync(baselinePath, `${JSON.stringify({ files: counts }, null, 2)}\n`);
      console.log(JSON.stringify({ totals: summarizeCounts(counts), files: Object.keys(counts).length }, null, 2));
    } else if (!existsSync(baselinePath)) {
      console.error(`Missing ${BASELINE_PATH}; create it with node scripts/gates/ui-craft.mjs --write-baseline.`);
      process.exitCode = 1;
    } else {
      const budget = JSON.parse(readFileSync(baselinePath, "utf8"));
      let result = evaluateUiCraftBudget({ files, budget });
      if (arg === "--shrink" && !result.invalid.length && !result.increases.length) {
        const shrunk = shrinkBudget({ files, budget });
        writeFileSync(baselinePath, `${JSON.stringify(shrunk, null, 2)}\n`);
        result = evaluateUiCraftBudget({ files, budget: shrunk });
      }
      const messages = [...result.invalid, ...result.increases, ...result.stale];
      for (const message of messages) console.error(message);
      if (messages.length) process.exitCode = 1;
    }
  }
}
