/**
 * scripts/inline-static-html.mjs
 * With src/app/loading.tsx present, React writes larger pages as "loading screen + hidden content"
 * and swaps them with a script. These pages are fully static, so the swap is done here instead:
 * the content is in the first HTML for crawlers and for readers without JavaScript.
 * Runs at the end of `npm run build` and fails the build if a page does not have the expected shape.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PENDING = /<!--\$\?--><template id="B:(\w+)"><\/template>[\s\S]*?<!--\/\$-->/;

export function inlineStaticHtml(html) {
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
  return out;
}

function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? htmlFiles(full) : e.name.endsWith(".html") ? [full] : [];
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let changed = 0;
  const files = htmlFiles("out");
  for (const file of files) {
    const before = fs.readFileSync(file, "utf-8");
    const after = inlineStaticHtml(before);
    if (after.includes('<div hidden id="S:')) throw new Error(`${file}: content is still hidden`);
    if (after !== before) {
      fs.writeFileSync(file, after);
      changed++;
    }
  }
  console.log(`inline-static-html: ${changed}/${files.length} pages rewritten`);
}
