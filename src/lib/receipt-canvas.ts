/**
 * src/lib/receipt-canvas.ts
 * Draws the autopsy receipt with the browser's own Canvas 2D API and exports it as PNG.
 * The content is built first as plain data (buildReceipt), so it can be tested without a canvas.
 */
import { formatDday } from "./eol-cycles";
import type { StackItem, SwapPlan } from "./stack-assess";

export interface ReceiptTool {
  name: string;
  license: string;
  licenseRisk: boolean;
  eol: string;
  eolRisk: boolean;
  osv: string;
  ranks: string;
  score: number;
  swap: string | null;
}

export interface ReceiptModel {
  target: string;
  sources: string;
  week: string;
  issuedAt: string;
  tools: ReceiptTool[];
  hiddenTools: number;
  score: number;
  before: number;
  after: number;
  swapCount: number;
}

export interface ReceiptInput {
  target: string;
  sources: string[];
  week: string;
  items: StackItem[];
  plans: SwapPlan[];
  before: number;
  after: number;
  issuedAt: Date;
}

const MAX_TOOLS = 8;

/** Highest blindspot score in the stack: one bad tool is enough to stop a rollout. */
export function stackBlindspotScore(items: StackItem[]): number {
  return items.reduce((max, i) => Math.max(max, i.autopsy.blindspot_score), 0);
}

export function buildReceipt(input: ReceiptInput): ReceiptModel {
  const sorted = [...input.items].sort(
    (a, b) => b.warnings.length - a.warnings.length || b.autopsy.blindspot_score - a.autopsy.blindspot_score
  );
  const rank = (r: number | null) => (r === null ? "-" : String(r));
  return {
    target: input.target,
    sources: input.sources.join(", ") || "직접 고른 조합",
    week: input.week,
    issuedAt: `${input.issuedAt.getFullYear()}-${String(input.issuedAt.getMonth() + 1).padStart(2, "0")}-${String(input.issuedAt.getDate()).padStart(2, "0")}`,
    tools: sorted.slice(0, MAX_TOOLS).map((i) => {
      const { ranks } = i.autopsy.tool;
      const osv = i.autopsy.ledger.osv;
      const plan = input.plans.find((p) => p.fromSlug === i.slug);
      return {
        name: i.eol.cycle ? `${i.autopsy.tool.name} ${i.eol.cycle}` : i.autopsy.tool.name,
        license: i.licenseLabel,
        licenseRisk: i.warnings.some((w) => w.kind === "license"),
        eol: i.eol.date && i.eol.days !== null ? `${i.eol.date} ${formatDday(i.eol.days)}` : i.eol.label,
        eolRisk: i.warnings.some((w) => w.kind === "eol"),
        osv: osv.status === "ok" ? `누적 ${osv.total_advisories ?? 0}건` : "해당 없음",
        ranks: `ko ${rank(ranks.ko.rank)} · en ${rank(ranks.en.rank)} · ja ${rank(ranks.ja.rank)}`,
        score: i.autopsy.blindspot_score,
        swap: plan ? `${plan.toName}${plan.kind !== "upgrade" && plan.targetCycle ? ` ${plan.targetCycle}` : ""}` : null,
      };
    }),
    hiddenTools: Math.max(0, sorted.length - MAX_TOOLS),
    score: stackBlindspotScore(input.items),
    before: input.before,
    after: input.after,
    swapCount: input.plans.length,
  };
}

const WIDTH = 560;
const PAD = 36;
const TOOL_H = 122;
const COL2 = 296;
const C = {
  sheet: "#FFFDF8",
  ink: "#141619",
  soft: "#525860",
  rule: "#DDD7CA",
  risk: "#B42318",
  ochre: "#9A5B13",
  pine: "#166534",
};
const SANS = `Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
const MONO = `"JetBrains Mono", SFMono-Regular, Consolas, Pretendard, "Malgun Gothic", monospace`;

export function receiptHeight(model: ReceiptModel): number {
  return 254 + model.tools.length * TOOL_H + (model.hiddenTools > 0 ? 34 : 0) + 156;
}

/** Shortens text with an ellipsis so it never runs past `max` pixels. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

export function drawReceipt(canvas: HTMLCanvasElement, model: ReceiptModel, scale = 2): void {
  const height = receiptHeight(model);
  canvas.width = WIDTH * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 브라우저는 Canvas 2D를 지원하지 않습니다.");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.textBaseline = "alphabetic";

  const inner = WIDTH - PAD * 2;
  const text = (
    s: string,
    x: number,
    y: number,
    o: { size?: number; weight?: number; color?: string; mono?: boolean; right?: boolean; max?: number } = {}
  ) => {
    ctx.font = `${o.weight ?? 400} ${o.size ?? 14}px ${o.mono ? MONO : SANS}`;
    ctx.fillStyle = o.color ?? C.ink;
    ctx.textAlign = o.right ? "right" : "left";
    ctx.fillText(fit(ctx, s, o.max ?? inner), x, y);
  };
  const rule = (y: number, color = C.rule, w = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(PAD, Math.round(y), inner, w);
  };

  ctx.fillStyle = C.sheet;
  ctx.fillRect(0, 0, WIDTH, height);

  // Header
  text("스택 부검 영수증", PAD, 66, { size: 26, weight: 700 });
  text(model.issuedAt, WIDTH - PAD, 66, { size: 14, mono: true, color: C.soft, right: true });
  rule(84, C.ink, 2);
  const row = (label: string, value: string, y: number, color = C.ink, weight = 400) => {
    text(label, PAD, y, { size: 14, color: C.soft });
    text(value, PAD + 104, y, { size: 15, weight, color, max: inner - 104 });
  };
  row("대상", model.target, 118, C.ink, 600);
  row("읽은 파일", model.sources, 146);
  row("측정 주", `GenRank.com ${model.week}`, 174);
  row(
    "사각지대 지수",
    `${model.score}/100 (가장 높은 도구 기준)`,
    202,
    model.score >= 60 ? C.risk : model.score >= 30 ? C.ochre : C.pine,
    600
  );
  rule(222);

  // Tools
  let y = 222;
  const cell = (label: string, value: string, x: number, cy: number, color: string, max: number) => {
    text(label, PAD + x, cy, { size: 13, color: C.soft });
    text(value, PAD + x + (x === 0 ? 66 : 40), cy, { size: 14, color, max });
  };
  for (const t of model.tools) {
    text(t.name, PAD, y + 32, { size: 18, weight: 700, max: inner - 110 });
    text(`지수 ${t.score}`, WIDTH - PAD, y + 32, { size: 14, color: C.soft, right: true });
    cell("라이선스", t.license, 0, y + 57, t.licenseRisk ? C.risk : C.ink, COL2 - 80);
    cell("OSV", t.osv, COL2, y + 57, C.ink, inner - COL2 - 40);
    cell("지원 종료", t.eol, 0, y + 80, t.eolRisk ? C.ochre : C.ink, COL2 - 80);
    cell("순위", t.ranks, COL2, y + 80, C.ink, inner - COL2 - 40);
    if (t.swap) text(`교체 → ${t.swap}`, PAD, y + 104, { size: 14, weight: 600, color: C.pine });
    y += TOOL_H;
    rule(y - 1);
  }
  if (model.hiddenTools > 0) {
    text(`외 ${model.hiddenTools}개 도구`, PAD, y + 22, { size: 13, color: C.soft });
    y += 34;
  }

  // Total
  rule(y - 2, C.ink, 2);
  text("경고 합계", PAD, y + 44, { size: 16, weight: 600 });
  if (model.after < model.before) {
    text(`${model.before}건 → ${model.after}건`, WIDTH - PAD, y + 48, {
      size: 30,
      weight: 700,
      color: C.pine,
      right: true,
    });
    text(`고른 교체 ${model.swapCount}개를 적용했을 때`, PAD, y + 66, { size: 13, color: C.soft });
  } else {
    text(`${model.before}건`, WIDTH - PAD, y + 48, {
      size: 30,
      weight: 700,
      color: model.before > 0 ? C.risk : C.pine,
      right: true,
    });
  }
  rule(y + 90);
  text("출처: GenRank.com", PAD, y + 120, { size: 14, weight: 700 });
  text("endoflife.date · OSV.dev · GitHub 공개 원장", PAD, y + 142, { size: 13, color: C.soft });
  text("AI 추천 순위는 품질·보안 순위가 아닙니다. 도입 전에 원문을 확인하세요.", PAD, y + 162, {
    size: 13,
    color: C.soft,
  });
}

export function receiptToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG를 만들지 못했습니다."))), "image/png");
  });
}
