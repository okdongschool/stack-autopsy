/**
 * src/lib/patch-generator.ts
 * Rewrites docker-compose.yml / Dockerfile / package.json for accepted swaps and prints a
 * unified diff that `git apply` accepts. The PR gate workflow lives in ./pr-gate.
 */
import { detectManifestKind, parseImageRef, slugForPackage, type ManifestFile } from "./manifest-parse";
import type { SwapPlan } from "./stack-assess";

export { GATE_FILE_NAME, gateRulesForStack, generateGateWorkflow } from "./pr-gate";

/* ---------- unified diff ---------- */

type Op = { type: " " | "-" | "+"; line: string };

function diffLines(a: string[], b: string[]): Op[] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const ma = a.slice(head, a.length - tail);
  const mb = b.slice(head, b.length - tail);

  // Longest common subsequence, on the changed middle only.
  const lcs: number[][] = Array.from({ length: ma.length + 1 }, () => new Array<number>(mb.length + 1).fill(0));
  for (let i = ma.length - 1; i >= 0; i--) {
    for (let j = mb.length - 1; j >= 0; j--) {
      lcs[i][j] = ma[i] === mb[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const middle: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < ma.length || j < mb.length) {
    if (i < ma.length && j < mb.length && ma[i] === mb[j]) {
      middle.push({ type: " ", line: ma[i] });
      i++;
      j++;
    } else if (i < ma.length && (j >= mb.length || lcs[i + 1][j] >= lcs[i][j + 1])) {
      middle.push({ type: "-", line: ma[i++] });
    } else {
      middle.push({ type: "+", line: mb[j++] });
    }
  }
  const keep = (line: string): Op => ({ type: " ", line });
  return [...a.slice(0, head).map(keep), ...middle, ...a.slice(a.length - tail).map(keep)];
}

const NO_NEWLINE = "\n\\ No newline at end of file";

function toDiffLines(text: string): string[] {
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") {
    lines.pop();
    return lines;
  }
  // A last line without a newline is different from the same text with one.
  lines[lines.length - 1] += NO_NEWLINE;
  return lines;
}

export function createUnifiedDiff(path: string, before: string, after: string, context = 3): string {
  if (before === after) return "";
  const ops = diffLines(toDiffLines(before), toDiffLines(after));

  const ranges: Array<[number, number]> = [];
  ops.forEach((op, i) => {
    if (op.type === " ") return;
    const from = Math.max(0, i - context);
    const to = Math.min(ops.length - 1, i + context);
    const last = ranges[ranges.length - 1];
    if (last && from <= last[1] + 1) last[1] = to;
    else ranges.push([from, to]);
  });

  const out = [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`];
  let oldLine = 1;
  let newLine = 1;
  let cursor = 0;
  for (const [from, to] of ranges) {
    // Lines between hunks are unchanged, so both counters move together.
    oldLine += from - cursor;
    newLine += from - cursor;
    const body = ops.slice(from, to + 1);
    const oldCount = body.filter((o) => o.type !== "+").length;
    const newCount = body.filter((o) => o.type !== "-").length;
    out.push(`@@ -${oldCount ? oldLine : oldLine - 1},${oldCount} +${newCount ? newLine : newLine - 1},${newCount} @@`);
    out.push(...body.map((o) => o.type + o.line));
    oldLine += oldCount;
    newLine += newCount;
    cursor = to + 1;
  }
  return out.join("\n") + "\n";
}

/* ---------- file rewriting ---------- */

const COMPOSE_LINE = /^(\s*(?:-\s*)?image\s*:\s*)(["']?)([^"'\s#]+)(\2.*)$/;
const FROM_LINE = /^(\s*FROM\s+(?:--platform=\S+\s+)?)()(\S+)(.*)$/i;

/** redis-stack, k3s and friends share a tool but are not plain server images. */
const PLAIN_SERVER_IMAGES = new Set([
  "redis",
  "mongo",
  "mysql",
  "postgres",
  "hashicorp/terraform",
  "grafana/grafana",
  "grafana/grafana-oss",
  "grafana/grafana-enterprise",
  "prom/prometheus",
]);

function targetImage(raw: string, swap: SwapPlan): string | null {
  if (!swap.image) return null;
  const tag = parseImageRef(raw)?.tag ?? "";
  const suffix = swap.keepSuffix.find((s) => new RegExp(`(^|-)${s}`).test(tag));
  const withSuffix = suffix ? `${swap.image}-${suffix}` : swap.image;
  if (swap.kind !== "upgrade") return withSuffix;
  // An upgrade keeps the original image name; swap.image is then just the new tag.
  const noDigest = raw.split("@")[0];
  const colon = noDigest.lastIndexOf(":");
  const name = colon > noDigest.lastIndexOf("/") ? noDigest.slice(0, colon) : noDigest;
  return `${name}:${withSuffix}`;
}

/** Lines of the compose service that contains `index`, as [start, end). */
function serviceBlock(lines: string[], index: number): [number, number] {
  const indent = (l: string) => l.length - l.trimStart().length;
  const own = indent(lines[index]);
  const inside = (l: string) => l.trim() === "" || indent(l) >= own;
  let start = index;
  while (start > 0 && inside(lines[start - 1])) start--;
  let end = index + 1;
  while (end < lines.length && inside(lines[end])) end++;
  return [start, end];
}

/** Port, volume and env names that only make sense for the database being replaced. */
const TO_POSTGRES: Record<string, Array<[RegExp, string]>> = {
  mongodb: [
    [/(?<=["'\s:-])27017:27017\b/, "5432:5432"],
    [/:\/data\/db(?=["'\s:]|$)/, ":/var/lib/postgresql"],
    [/\bMONGO_INITDB_ROOT_USERNAME\b/, "POSTGRES_USER"],
    [/\bMONGO_INITDB_ROOT_PASSWORD\b/, "POSTGRES_PASSWORD"],
    [/\bMONGO_INITDB_DATABASE\b/, "POSTGRES_DB"],
  ],
  mysql: [
    [/(?<=["'\s:-])3306:3306\b/, "5432:5432"],
    [/:\/var\/lib\/mysql(?=["'\s:]|$)/, ":/var/lib/postgresql"],
    [/\bMYSQL_USER\b/, "POSTGRES_USER"],
    [/\bMYSQL_ROOT_PASSWORD\b/, "POSTGRES_PASSWORD"],
    [/\bMYSQL_DATABASE\b/, "POSTGRES_DB"],
  ],
};

function rewriteServiceForPostgres(
  lines: string[],
  imageIndex: number,
  rules: Array<[RegExp, string]>,
  eol: string,
  notes: string[]
) {
  const [start, end] = serviceBlock(lines, imageIndex);
  let hasPassword = false;
  let hasEnvironment = false;
  for (let k = start; k < end; k++) {
    for (const [from, to] of rules) lines[k] = lines[k].replace(from, to);
    if (/POSTGRES_PASSWORD/.test(lines[k])) hasPassword = true;
    if (/^\s*(environment|env_file)\s*:/.test(lines[k])) hasEnvironment = true;
    if (/mongosh|mysqladmin/.test(lines[k])) notes.push("healthcheck 명령은 pg_isready로 직접 바꿔야 합니다.");
  }
  if (hasPassword) return;
  if (hasEnvironment) {
    notes.push("PostgreSQL 컨테이너에는 POSTGRES_PASSWORD 환경 변수가 필요합니다.");
    return;
  }
  const pad = lines[imageIndex].match(/^\s*/)![0];
  lines.splice(
    imageIndex + 1,
    0,
    `${pad}environment:${eol}`,
    `${pad}  POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:?set a password}${eol}`
  );
}

function rewriteImages(content: string, kind: "compose" | "dockerfile", swaps: SwapPlan[], notes: string[]): string {
  const lines = content.split("\n");
  const re = kind === "compose" ? COMPOSE_LINE : FROM_LINE;
  for (let i = 0; i < lines.length; i++) {
    const eol = lines[i].endsWith("\r") ? "\r" : "";
    const m = lines[i].replace(/\r$/, "").match(re);
    const ref = m ? parseImageRef(m[3]) : null;
    if (!m || !ref) continue;
    const slug = slugForPackage("image", ref.name);
    const swap = swaps.find((s) => s.fromSlug === slug);
    const next = swap ? targetImage(m[3], swap) : null;
    if (!swap || !next) continue;
    if (!PLAIN_SERVER_IMAGES.has(ref.name)) {
      notes.push(`${ref.name}: 확장 이미지라 자동으로 바꾸지 않았습니다.`);
      continue;
    }
    if (kind === "dockerfile" && !swap.dockerfile) {
      notes.push(`Dockerfile의 FROM ${m[3]} 줄은 직접 바꿔야 합니다.`);
      continue;
    }
    lines[i] = `${m[1]}${m[2]}${next}${m[4]}${eol}`;
    if (kind !== "compose" || swap.targetSlug !== "postgresql") continue;
    if (swap.kind === "upgrade") {
      // The official image moved its data directory in version 18.
      const [start, end] = serviceBlock(lines, i);
      for (let k = start; k < end && Number(swap.targetCycle) >= 18; k++) {
        lines[k] = lines[k].replace(/:\/var\/lib\/postgresql\/data(?=["'\s:]|$)/, ":/var/lib/postgresql");
      }
    } else {
      rewriteServiceForPostgres(lines, i, TO_POSTGRES[swap.fromSlug] ?? [], eol, notes);
    }
  }
  return lines.join("\n");
}

function rewritePackageJson(content: string, swaps: SwapPlan[]): string {
  const lines = content.split("\n");
  for (const { npm } of swaps) {
    if (!npm) continue;
    let present = lines.some((l) => l.trimStart().startsWith(`"${npm.name}"`));
    for (const from of npm.from) {
      const idx = lines.findIndex((l) => new RegExp(`^\\s*"${from}"\\s*:\\s*"[^"]*"\\s*,?\\s*$`).test(l));
      if (idx < 0) continue;
      if (!present) {
        lines[idx] = lines[idx].replace(/"[^"]*"\s*:\s*"[^"]*"/, `"${npm.name}": "${npm.range}"`);
        present = true;
        continue;
      }
      const wasLast = !/,\s*$/.test(lines[idx]);
      lines.splice(idx, 1);
      if (wasLast && idx > 0) lines[idx - 1] = lines[idx - 1].replace(/,(\s*)$/, "$1");
    }
  }
  const next = lines.join("\n");
  try {
    JSON.parse(next.replace(/^﻿/, ""));
    return next;
  } catch {
    // Unusual formatting: leave the file alone rather than hand out a broken one.
    return content;
  }
}

export interface SafeSwapPatch {
  /** Empty string when no file needs a change */
  diff: string;
  files: Array<{ path: string; added: number; removed: number }>;
  notes: string[];
}

export function buildSafeSwapPatch(files: ManifestFile[], swaps: SwapPlan[]): SafeSwapPatch {
  const parts: string[] = [];
  const changed: SafeSwapPatch["files"] = [];
  const notes: string[] = [];
  for (const file of files) {
    const kind = detectManifestKind(file.path, file.content);
    let next = file.content;
    if (kind === "compose" || kind === "dockerfile") next = rewriteImages(file.content, kind, swaps, notes);
    else if (kind === "package_json") next = rewritePackageJson(file.content, swaps);
    const diff = createUnifiedDiff(file.path, file.content, next);
    if (!diff) continue;
    parts.push(diff);
    const body = diff.split("\n").slice(3);
    changed.push({
      path: file.path,
      added: body.filter((l) => l.startsWith("+")).length,
      removed: body.filter((l) => l.startsWith("-")).length,
    });
  }
  return { diff: parts.join(""), files: changed, notes: [...new Set(notes)] };
}

const BASELINE_IMAGE: Record<string, string> = {
  postgresql: "postgres:latest",
  mysql: "mysql:latest",
  redis: "redis:latest",
  mongodb: "mongo:latest",
  terraform: "hashicorp/terraform:latest",
  grafana: "grafana/grafana:latest",
  prometheus: "prom/prometheus:latest",
};

/** Compose file for a stack that was picked by hand, so the diff has something to compare with. */
export function buildBaselineCompose(slugs: string[]): ManifestFile | null {
  const services = slugs.filter((s) => BASELINE_IMAGE[s]);
  if (services.length === 0) return null;
  const body = services.map((s) => `  ${s}:\n    image: ${BASELINE_IMAGE[s]}\n`).join("");
  return { path: "docker-compose.yml", content: `services:\n${body}` };
}
