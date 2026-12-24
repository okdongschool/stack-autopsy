/**
 * scripts/inline-static-html.mjs
 * 1) With src/app/loading.tsx present, React writes larger pages as "loading screen + hidden content"
 *    and swaps them with a script. These pages are fully static, so the swap is done here instead:
 *    the content is in the first HTML for crawlers and for readers without JavaScript.
 * 2) Inlines the small compiled stylesheet into <head> as a <style> tag so initial HTML carries
 *    the full archival ledger palette, typography, and responsive mobile rules with zero render-blocking wait.
 * Runs at the end of `npm run build` and fails the build if a page does not have the expected shape.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PENDING = /<!--\$\?--><template id="B:(\w+)"><\/template>[\s\S]*?<!--\/\$-->/;
const CSS_LINK = /<link rel="stylesheet" href="(\/_next\/static\/css\/[^"]+\.css)"[^>]*\/>/g;

export function inlineStaticHtml(html, cssByHref = new Map()) {
  let out = html;
  for (let match = PENDING.exec(out); match; match = PENDING.exec(out)) {
    const open = `<div hidden id="S:${match[1]}">`;
    const start = out.indexOf(open);
    // React puts its swap script directly after the hidden block.
    const end = out.indexOf("</div><script>$RB=", start);
    if (start < 0 || end < 0) throw new Error(`hidden content for boundary ${match[1]} not found`);
    const content = out.slice(start + open.length, end);
    out = out.slice(0, start) + out.slice(end + "</div>".length);
    // Replacer function: page text may contain "$&"-like sequences.
    out = out.replace(match[0], () => `<!--$-->${content}<!--/$-->`);
  }

  if (cssByHref.size > 0 && !out.includes('data-inline-css="stack-autopsy"')) {
    const inlined = [];
    for (const m of out.matchAll(CSS_LINK)) {
      const css = cssByHref.get(m[1]);
      if (css) inlined.push(css);
    }
    if (inlined.length > 0) {
      const styleBlock = `<style data-inline-css="stack-autopsy">${inlined.join("\n")}</style>`;
      out = out.replace("</head>", () => `${styleBlock}</head>`);
    }
  }
  return out;
}

function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? htmlFiles(full) : e.name.endsWith(".html") ? [full] : [];
  });
}

function loadBuiltCss(outDir) {
  const map = new Map();
  const cssDir = path.join(outDir, "_next", "static", "css");
  if (!fs.existsSync(cssDir)) return map;
  for (const name of fs.readdirSync(cssDir)) {
    if (!name.endsWith(".css")) continue;
    const raw = fs.readFileSync(path.join(cssDir, name), "utf-8");
    // Prevent accidental </style> breakouts if any string contains it.
    map.set(`/_next/static/css/${name}`, raw.replace(/<\/style>/gi, "<\\/style>"));
  }
  return map;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let changed = 0;
  const files = htmlFiles("out");
  const cssMap = loadBuiltCss("out");
  for (const file of files) {
    const before = fs.readFileSync(file, "utf-8");
    const after = inlineStaticHtml(before, cssMap);
    if (after.includes('<div hidden id="S:')) throw new Error(`${file}: content is still hidden`);
    if (after !== before) {
      fs.writeFileSync(file, after);
      changed++;
    }
  }
  console.log(`inline-static-html: ${changed}/${files.length} pages rewritten (${cssMap.size} CSS bundle inlined)`);
}
