const ZERO_TOKEN = /^[+-]?(?:0+(?:\.0*)?|\.0+)%?$/;
export const HEIGHT_PROPERTY = /^(?:(?:min|max)-)?(?:height|block-size)$/;
const VIEWPORT_UNIT = /(?<![\d.])100vh\b/gi;
const NON_TEXT_INPUT_TYPE = /\[\s*type\s*=\s*['"]?(?:checkbox|radio|hidden|submit|button|reset|image|range|color|file)['"]?\s*\]/i;

function splitTopLevel(value, separatorPattern) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      if (depth > 0) depth--;
    } else if (depth === 0 && separatorPattern.test(ch)) {
      const part = value.slice(start, i).trim();
      if (part) parts.push(part);
      start = i + 1;
    }
  }
  const tail = value.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function topLevelWords(value) {
  return splitTopLevel(value, /[\s,/]/).filter((part) => !part.includes("("));
}

export function transitionsAll(value) {
  return topLevelWords(value).some((word) => word.toLowerCase() === "all");
}

export function hasEaseIn(value) {
  return topLevelWords(value).some((word) => word.toLowerCase() === "ease-in");
}

export function scalesToZero(value, property = "transform") {
  if (property === "scale") {
    return topLevelWords(value).some((word) => ZERO_TOKEN.test(word));
  }
  const lower = value;
  const pattern = /\b(scale(?:[xyz]|3d)?)\s*\(/gi;
  let match;
  while ((match = pattern.exec(lower)) !== null) {
    let depth = 1;
    let i = pattern.lastIndex;
    const argsStart = i;
    while (i < lower.length && depth > 0) {
      if (lower[i] === "(") depth++;
      else if (lower[i] === ")") depth--;
      i++;
    }
    const argsText = lower.slice(argsStart, depth === 0 ? i - 1 : i);
    const args = splitTopLevel(argsText, /[\s,]/);
    if (args.some((arg) => ZERO_TOKEN.test(arg))) return true;
  }
  return false;
}

export function dynamicHeight(value) {
  let changed = false;
  const parts = value.split(/((?:"[^"\\]*(?:\\[\s\S][^"\\]*)*"|'[^'\\]*(?:\\[\s\S][^'\\]*)*'))/);
  const updated = parts.map((segment, index) => {
    if (index % 2 === 1) return segment;
    const next = segment.replace(VIEWPORT_UNIT, "100dvh");
    if (next !== segment) changed = true;
    return next;
  });
  return changed ? updated.join("") : null;
}

export function equivalentCssValue(left, right) {
  const normalize = (value) =>
    value
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/\s*([()+*/,])\s*/g, "$1")
      .replace(/\s+-\s+/g, "-");
  return normalize(left) === normalize(right);
}

export function supportsDvh(query) {
  return /^\(\s*(?:(?:min|max)-)?(?:height|block-size)\s*:\s*100dvh\s*\)$/i.test(query.trim());
}

export function isHoverSelector(selector) {
  const unquoted = selector.replace(
    /\\[\s\S]|\/\*[\s\S]*?\*\/|"[^"\\]*(?:\\[\s\S][^"\\]*)*"|'[^'\\]*(?:\\[\s\S][^'\\]*)*'/g,
    " ",
  );
  return /(?<!:):hover(?![\w-])/i.test(unquoted);
}

export function isHoverMedia(query) {
  return query
    .split(",")
    .every((branch) => !/\b(?:not|or)\b/i.test(branch) && /\(\s*hover\s*:\s*hover\s*\)/i.test(branch));
}

export function isDesktopMinWidthMedia(query) {
  return query
    .split(",")
    .every((branch) => !/\b(?:not|or)\b/i.test(branch) && /\(\s*(?:min-width\s*:|width\s*>=)/i.test(branch));
}

export function isSmallFont(value) {
  if (typeof value === "number") return value >= 0 && value < 16;
  if (typeof value !== "string") return false;
  const length = /^(\d*\.?\d+)(px|rem)$/i.exec(value.trim());
  return length !== null && Number(length[1]) * (length[2].toLowerCase() === "rem" ? 16 : 1) < 16;
}

export function isTextInputSelector(selector) {
  const cleaned = selector.replace(/\/\*[\s\S]*?\*\//g, " ");
  return splitTopLevel(cleaned, /,/).some((branch) => {
    const stripped = branch.replace(/:(?:not|where|is|has)\([^)]*\)/gi, " ");
    if (!/(?:^|[\s>+~])input(?![\w-])/i.test(stripped)) return false;
    return !NON_TEXT_INPUT_TYPE.test(branch);
  });
}

function stripCssCommentsPreserveLines(source) {
  let out = "";
  let quote = null;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < source.length) {
        out += source[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
    } else if (ch === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end < 0 ? source.length : end + 2;
      for (let j = i; j < stop; j++) out += source[j] === "\n" ? "\n" : " ";
      i = stop - 1;
    } else {
      out += ch;
    }
  }
  return out;
}

function parseCssNodes(source, state, parent) {
  const nodes = [];
  const len = source.length;
  while (state.i < len) {
    while (state.i < len && /\s/.test(source[state.i])) {
      if (source[state.i] === "\n") state.line++;
      state.i++;
    }
    if (state.i >= len) break;
    if (source[state.i] === "}") {
      state.i++;
      break;
    }
    const start = state.i;
    const startLine = state.line;
    let parenDepth = 0;
    let bracketDepth = 0;
    let quote = null;
    let terminator = null;
    while (state.i < len) {
      const ch = source[state.i];
      if (ch === "\n") state.line++;
      if (quote) {
        if (ch === "\\" && state.i + 1 < len) {
          state.i++;
          if (source[state.i] === "\n") state.line++;
        } else if (ch === quote) {
          quote = null;
        }
        state.i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === "(") {
        parenDepth++;
      } else if (ch === ")" && parenDepth > 0) {
        parenDepth--;
      } else if (ch === "[") {
        bracketDepth++;
      } else if (ch === "]" && bracketDepth > 0) {
        bracketDepth--;
      } else if (parenDepth === 0 && bracketDepth === 0 && (ch === "{" || ch === ";" || ch === "}")) {
        terminator = ch;
        break;
      }
      state.i++;
    }
    const prelude = source.slice(start, state.i).trim();
    if (terminator === "{") {
      state.i++;
      if (prelude.startsWith("@")) {
        const match = /^@([\w-]+)\s*([\s\S]*)$/.exec(prelude);
        const node = {
          type: "atrule",
          name: match ? match[1] : prelude.slice(1),
          params: match ? match[2].trim() : "",
          line: startLine,
          parent,
          nodes: [],
        };
        node.nodes = parseCssNodes(source, state, node);
        nodes.push(node);
      } else {
        const node = {
          type: "rule",
          selector: prelude,
          line: startLine,
          parent,
          nodes: [],
        };
        node.nodes = parseCssNodes(source, state, node);
        nodes.push(node);
      }
    } else {
      if (terminator === ";") state.i++;
      if (!prelude) {
        if (terminator === "}") {
          state.i++;
          break;
        }
        continue;
      }
      if (prelude.startsWith("@")) {
        const match = /^@([\w-]+)\s*([\s\S]*)$/.exec(prelude);
        nodes.push({
          type: "atrule",
          name: match ? match[1] : prelude.slice(1),
          params: match ? match[2].trim() : "",
          line: startLine,
          parent,
          nodes: null,
        });
      } else {
        const colon = prelude.indexOf(":");
        if (colon > 0) {
          const prop = prelude.slice(0, colon).trim();
          let value = prelude.slice(colon + 1).trim();
          let important = false;
          const impMatch = /!\s*important\s*$/i.exec(value);
          if (impMatch) {
            important = true;
            value = value.slice(0, impMatch.index).trim();
          }
          nodes.push({
            type: "decl",
            prop,
            value,
            important,
            line: startLine,
            parent,
          });
        }
      }
      if (terminator === "}") {
        state.i++;
        break;
      }
    }
  }
  return nodes;
}

export function parseCss(source) {
  const stripped = stripCssCommentsPreserveLines(source);
  const root = { type: "root", parent: null, nodes: [] };
  root.nodes = parseCssNodes(stripped, { i: 0, line: 1 }, root);
  return root;
}

const isAtRule = (node, name) => node.type === "atrule" && node.name.toLowerCase() === name;
const isDvhGuard = (node) => isAtRule(node, "supports") && supportsDvh(node.params);
const after = (node) => {
  const siblings = node.parent?.nodes ?? [];
  const index = siblings.indexOf(node);
  return index === -1 ? [] : siblings.slice(index + 1);
};

function hasDvhOverride(decl, prop, value) {
  const matches = (node) =>
    node.type === "decl" &&
    node.prop.toLowerCase() === prop &&
    (!decl.important || node.important) &&
    equivalentCssValue(node.value, value);
  const inRule = (node, selector) =>
    node.type === "rule" && node.selector === selector && node.nodes.some(matches);
  const selector = decl.parent?.type === "rule" ? decl.parent.selector : null;
  return (
    after(decl).some(
      (node) =>
        matches(node) ||
        (isDvhGuard(node) && node.nodes?.some((child) => matches(child) || inRule(child, "&"))),
    ) ||
    (selector !== null &&
      after(decl.parent).some(
        (node) =>
          inRule(node, selector) ||
          (isDvhGuard(node) && node.nodes?.some((child) => inRule(child, selector))),
      ))
  );
}

function hasHoverGuard(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (isAtRule(parent, "media") && isHoverMedia(parent.params)) return true;
  }
  return false;
}

function hasDesktopMinWidthGuard(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (isAtRule(parent, "media") && isDesktopMinWidthMedia(parent.params)) return true;
  }
  return false;
}

function walkCss(node, visit) {
  visit(node);
  if (Array.isArray(node.nodes)) {
    for (const child of node.nodes) walkCss(child, visit);
  }
}

export function cssCraftFindings(file, source) {
  const root = parseCss(source);
  const findings = [];
  const report = (node, rule, message) => {
    findings.push({ file, rule, line: node.line, message });
  };
  walkCss(root, (node) => {
    if (node.type === "decl") {
      const prop = node.prop.toLowerCase();
      if (/^(?:-webkit-)?transition(?:-property)?$/.test(prop) && transitionsAll(node.value)) {
        report(node, "css-no-transition-all", "Transition specific properties instead of all.");
      }
      if (/^(?:(?:-webkit-)?transform|scale)$/.test(prop) && scalesToZero(node.value, prop)) {
        report(node, "css-no-zero-scale", "Avoid scaling to zero.");
      }
      if (
        /^(?:-webkit-)?(?:transition|animation)(?:-timing-function)?$/.test(prop) &&
        hasEaseIn(node.value)
      ) {
        report(node, "css-no-ease-in", "Avoid ease-in timing in CSS transitions and animations.");
      }
      const dynamic = HEIGHT_PROPERTY.test(prop) && dynamicHeight(node.value);
      if (dynamic && !hasDvhOverride(node, prop, dynamic)) {
        report(
          node,
          "css-require-dynamic-viewport-height",
          "Use dvh or follow the vh declaration with its dvh override.",
        );
      }
      if (
        prop === "font-size" &&
        node.parent?.type === "rule" &&
        isTextInputSelector(node.parent.selector) &&
        !hasDesktopMinWidthGuard(node.parent) &&
        isSmallFont(node.value)
      ) {
        report(node, "css-no-small-input-text", "Use at least 16px for mobile input text.");
      }
    } else if (node.type === "rule") {
      if (isHoverSelector(node.selector) && !hasHoverGuard(node)) {
        report(node, "css-require-hover-media", "Guard hover selectors with @media (hover: hover).");
      }
    } else if (node.type === "atrule" && node.name.toLowerCase() === "custom-variant" && !node.nodes) {
      if (isHoverSelector(node.params) && !hasHoverGuard(node)) {
        report(node, "css-require-hover-media", "Guard hover selectors with @media (hover: hover).");
      }
    }
  });
  return findings;
}
