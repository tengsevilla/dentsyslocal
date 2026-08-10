/**
 * Contrast check for the theme in src/app/globals.css.
 *
 * Parses the OKLCH tokens straight out of the stylesheet — so it cannot drift
 * from the real palette — converts them to sRGB and reports the WCAG ratio for
 * every pair that actually appears in the UI.
 *
 * Run: node scripts/check-contrast.mjs
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(here, "..", "src", "app", "globals.css"), "utf8");

/**
 * Pull the `:root { … }` and `.dark { … }` custom-property blocks.
 *
 * Comments are stripped first and values may not span lines. Both matter: a
 * comment mentioning `--primary:` followed by prose would otherwise be parsed
 * as a declaration whose value ran on until the next semicolon, swallowing the
 * real declarations after it and silently checking the wrong colours.
 */
function readTokens(selector) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const start = withoutComments.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`No ${selector} block`);
  const body = withoutComments.slice(start, withoutComments.indexOf("\n}", start));
  const tokens = {};
  for (const match of body.matchAll(/--([\w-]+):\s*([^;\n]+);/g)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function parseOklch(value) {
  const m = value.match(
    /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)%\s*)?\)/,
  );
  if (!m) return null;
  return {
    L: parseFloat(m[1]),
    C: parseFloat(m[2]),
    h: parseFloat(m[3]),
    alpha: m[4] ? parseFloat(m[4]) / 100 : 1,
  };
}

/** OKLCH -> linear sRGB (Björn Ottosson's matrices). */
function oklchToLinearRgb({ L, C, h }) {
  const hr = (h * Math.PI) / 180;
  const a = C * Math.cos(hr);
  const b = C * Math.sin(hr);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => Math.min(1, Math.max(0, v)));
}

function relativeLuminance(linear) {
  const [r, g, b] = linear;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Composite a translucent token (borders use `oklch(1 0 0 / 13%)`) over its
 * backdrop, otherwise the ratio is meaningless.
 */
function luminance(value, backdropLinear) {
  const parsed = parseOklch(value);
  if (!parsed) return null;
  let linear = oklchToLinearRgb(parsed);
  if (parsed.alpha < 1 && backdropLinear) {
    linear = linear.map((v, i) => v * parsed.alpha + backdropLinear[i] * (1 - parsed.alpha));
  }
  return linear;
}

function contrast(fgLinear, bgLinear) {
  const a = relativeLuminance(fgLinear);
  const b = relativeLuminance(bgLinear);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, floor, description] */
const PAIRS = [
  ["foreground", "background", 7, "body text on the page"],
  ["foreground", "card", 7, "body text on a card"],
  ["muted-foreground", "card", 4.5, "secondary text on a card"],
  ["muted-foreground", "background", 4.5, "secondary text on the page"],
  ["muted-foreground", "muted", 4.5, "secondary text on a muted panel"],
  ["muted-foreground", "sidebar", 4.5, "secondary text in the sidebar"],
  ["primary-foreground", "primary", 4.5, "label on a primary button"],
  ["secondary-foreground", "secondary", 4.5, "label on a secondary button"],
  ["accent-foreground", "accent", 4.5, "label on a hovered row"],
  ["destructive", "card", 4.5, "warning text on a card"],
  ["destructive", "background", 4.5, "warning text on the page"],
  ["primary", "card", 4.5, "link/primary text on a card"],
  ["brand-panel-foreground", "brand-panel", 7, "sign-in panel text"],
  ["sidebar-foreground", "sidebar", 7, "sidebar navigation text"],
  ["sidebar-primary-foreground", "sidebar-primary", 4.5, "label on the selected nav item"],
  ["sidebar-accent-foreground", "sidebar-accent", 4.5, "label on a hovered nav item"],
  // Chart fills are graphics, so 3:1 is the applicable floor.
  ["chart-1", "card", 3, "chart series 1"],
  ["chart-2", "card", 3, "chart series 2"],
  ["chart-3", "card", 3, "chart series 3"],
  ["chart-4", "card", 3, "chart series 4"],
  ["chart-5", "card", 3, "chart series 5"],
];

let failures = 0;

for (const [themeName, selector] of [
  ["LIGHT", ":root"],
  ["DARK", ".dark"],
]) {
  const base = readTokens(":root");
  const tokens = selector === ":root" ? base : { ...base, ...readTokens(".dark") };
  console.log(`\n=== ${themeName} ===`);

  for (const [fg, bg, floor, label] of PAIRS) {
    const bgLinear = luminance(tokens[bg], null);
    const fgLinear = luminance(tokens[fg], bgLinear);
    if (!fgLinear || !bgLinear) {
      console.log(`  ?  ${label}: missing token (${fg} / ${bg})`);
      failures++;
      continue;
    }
    const ratio = contrast(fgLinear, bgLinear);
    const ok = ratio >= floor;
    if (!ok) failures++;
    console.log(
      `  ${ok ? "ok" : "FAIL"}  ${ratio.toFixed(2)}:1 (needs ${floor}) — ${label}`,
    );
  }
}

// Chart hues must also be separable from one another, not just from the card.
for (const [themeName, selector] of [
  ["LIGHT", ":root"],
  ["DARK", ".dark"],
]) {
  const base = readTokens(":root");
  const tokens = selector === ":root" ? base : { ...base, ...readTokens(".dark") };
  const hues = [1, 2, 3, 4, 5].map((n) => parseOklch(tokens[`chart-${n}`]).h);
  const gaps = [];
  for (let i = 0; i < hues.length; i++) {
    for (let j = i + 1; j < hues.length; j++) {
      let d = Math.abs(hues[i] - hues[j]) % 360;
      if (d > 180) d = 360 - d;
      gaps.push({ pair: `${i + 1}/${j + 1}`, d });
    }
  }
  const closest = gaps.sort((a, b) => a.d - b.d)[0];
  const ok = closest.d >= 40;
  if (!ok) failures++;
  console.log(
    `\n${themeName} chart hues: closest pair ${closest.pair} is ${closest.d.toFixed(0)}° apart ${ok ? "(ok)" : "(FAIL, needs 40°)"}`,
  );
}

console.log(
  failures === 0
    ? "\nAll pairs pass.\n"
    : `\n${failures} pair(s) below floor.\n`,
);
process.exit(failures === 0 ? 0 : 1);
