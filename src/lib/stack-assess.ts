/**
 * src/lib/stack-assess.ts
 * Turns detected tools into the numbers on screen. A pinned version is judged by its own
 * support date and license; only when no version is known does it fall back to the snapshot.
 */
import { shortLicenseNote } from "./autopsy-engine";
import type { ToolAutopsy } from "./types";
import type { DetectedTool } from "./manifest-parse";
import {
  SLUG_TO_EOL_PRODUCT,
  compareVersions,
  daysUntil,
  formatDday,
  matchCycle,
  type EolCycle,
  type EolCyclesFile,
} from "./eol-cycles";
import {
  LICENSE_CHANGED_AFTER,
  SWAP_CATALOG,
  UPGRADE_EFFORT,
  UPGRADE_TAGS,
  type SwapKind,
} from "./swap-catalog";

/** Same threshold the ledger axis uses. */
export const EOL_WARN_DAYS = 120;

export interface StackWarning {
  kind: "license" | "eol" | "maintenance";
  text: string;
}

export interface EolStatus {
  /** Cycle the pinned tag belongs to, or null when judged from the snapshot */
  cycle: string | null;
  date: string | null;
  days: number | null;
  /** True when the version was unknown and the product's nearest date was used */
  estimated: boolean;
  label: string;
}

export interface SwapPlan {
  kind: SwapKind;
  fromSlug: string;
  fromName: string;
  toName: string;
  targetSlug: string | null;
  license: string;
  licenseUrl: string;
  targetCycle: string | null;
  targetEol: string | null;
  effort: string;
  /** Full image reference; for `upgrade` just the new tag. Null when nothing in a file changes. */
  image: string | null;
  keepSuffix: string[];
  dockerfile: boolean;
  npm: { from: string[]; name: string; range: string } | null;
  warningsBefore: number;
  warningsAfter: StackWarning[];
}

export interface StackItem {
  slug: string;
  autopsy: ToolAutopsy;
  detected: DetectedTool;
  licenseLabel: string;
  licenseNote: string | null;
  eol: EolStatus;
  warnings: StackWarning[];
  swap: SwapPlan | null;
}

export function shortLicense(a: ToolAutopsy): string {
  return shortLicenseNote(a.tool.official_license_note);
}

function eolWarning(name: string, date: string, days: number): StackWarning | null {
  if (days < 0) return { kind: "eol", text: `${name} 지원이 ${date}에 끝났습니다 (${formatDday(days)})` };
  if (days <= EOL_WARN_DAYS) return { kind: "eol", text: `${name} 지원이 ${date}에 끝납니다 (${formatDday(days)})` };
  return null;
}

function assessEol(
  a: ToolAutopsy,
  detected: DetectedTool,
  cycles: EolCycle[],
  refMs: number
): { eol: EolStatus; warning: StackWarning | null } {
  const name = a.tool.name;
  const cycle = detected.pinned
    ? matchCycle(cycles, detected.pinned.tag)
    : detected.unpinnedImage
    ? cycles[0] ?? null
    : null;

  if (cycle) {
    if (typeof cycle.eol === "string") {
      const days = daysUntil(cycle.eol, refMs);
      return {
        eol: { cycle: cycle.cycle, date: cycle.eol, days, estimated: false, label: cycle.eol },
        warning: eolWarning(`${name} ${cycle.cycle}`, cycle.eol, days),
      };
    }
    return {
      eol: {
        cycle: cycle.cycle,
        date: null,
        days: null,
        estimated: false,
        label: cycle.eol ? "지원 종료" : "종료일 미정",
      },
      warning: cycle.eol ? { kind: "eol", text: `${name} ${cycle.cycle} 지원이 끝났습니다` } : null,
    };
  }

  const date = a.ledger.eol.nearest_active_eol_date ?? null;
  if (a.ledger.eol.status !== "ok" || !date) {
    const label =
      a.ledger.eol.status === "ok"
        ? "종료일 미정"
        : a.ledger.eol.status === "not_tracked"
        ? "등재 안 됨"
        : "조회 실패";
    return { eol: { cycle: null, date: null, days: null, estimated: true, label }, warning: null };
  }
  const days = daysUntil(date, refMs);
  return {
    eol: { cycle: null, date, days, estimated: true, label: date },
    warning: eolWarning(name, date, days),
  };
}

function assessLicense(
  a: ToolAutopsy,
  cycle: string | null
): { warnings: StackWarning[]; label: string; note: string | null } {
  const change = LICENSE_CHANGED_AFTER[a.tool.slug];
  if (change && cycle && compareVersions(cycle, change.cycle) <= 0) {
    return {
      warnings: [],
      label: change.license,
      note: `${cycle} 버전은 라이선스가 바뀌기 전이라 ${change.license}입니다`,
    };
  }
  const warnings = a.key_warnings
    .filter((w) => !w.includes("(EOL)"))
    .map((text): StackWarning => ({ kind: text.startsWith("저장소") ? "maintenance" : "license", text }));
  return { warnings, label: shortLicense(a), note: null };
}

/** Newest cycle that stays supported past the warning window. */
function bestCycle(cycles: EolCycle[], refMs: number): EolCycle | null {
  return (
    cycles.find((c) => c.eol === false || (typeof c.eol === "string" && daysUntil(c.eol, refMs) > EOL_WARN_DAYS)) ?? null
  );
}

function planSwap(
  a: ToolAutopsy,
  eol: EolStatus,
  warnings: StackWarning[],
  products: Record<string, EolCycle[]>,
  refMs: number
): SwapPlan | null {
  if (warnings.length === 0) return null;
  const slug = a.tool.slug;
  const base = { fromSlug: slug, fromName: a.tool.name, warningsBefore: warnings.length };

  const option = SWAP_CATALOG[slug];
  if (option && warnings.some((w) => w.kind === "license")) {
    const target = option.eolProduct ? bestCycle(products[option.eolProduct] ?? [], refMs) : null;
    if (option.eolProduct && !target) return null;
    return {
      ...base,
      kind: option.kind,
      toName: option.name,
      targetSlug: option.targetSlug,
      license: option.license,
      licenseUrl: option.licenseUrl,
      targetCycle: target?.cycle ?? null,
      targetEol: typeof target?.eol === "string" ? target.eol : null,
      effort: option.effort,
      image: option.image && target ? option.image(target.cycle) : null,
      keepSuffix: option.keepSuffix,
      dockerfile: option.dockerfile,
      npm: option.npm,
      warningsAfter: [],
    };
  }

  // Only the version is old: bump it instead of replacing the tool.
  const tagFor = UPGRADE_TAGS[slug];
  const product = SLUG_TO_EOL_PRODUCT[slug];
  if (!tagFor || !product || !warnings.some((w) => w.kind === "eol")) return null;
  const target = bestCycle(products[product] ?? [], refMs);
  if (!target || (eol.cycle && compareVersions(target.cycle, eol.cycle) <= 0)) return null;
  return {
    ...base,
    kind: "upgrade",
    toName: `${a.tool.name} ${target.cycle}`,
    targetSlug: slug,
    license: shortLicense(a),
    licenseUrl: a.tool.official_license_url,
    targetCycle: target.cycle,
    targetEol: typeof target.eol === "string" ? target.eol : null,
    effort: UPGRADE_EFFORT[slug] ?? "이미지 태그만 바꿉니다.",
    image: tagFor(target.cycle, target.latest),
    keepSuffix: ["alpine"],
    dockerfile: true,
    npm: null,
    warningsAfter: warnings.filter((w) => w.kind !== "eol"),
  };
}

export function assessStack(
  detected: DetectedTool[],
  bySlug: Record<string, ToolAutopsy>,
  products: EolCyclesFile["products"],
  refMs: number
): StackItem[] {
  return detected.flatMap((d) => {
    const a = bySlug[d.slug];
    if (!a) return [];
    const cycles = products[SLUG_TO_EOL_PRODUCT[d.slug]] ?? [];
    const { eol, warning } = assessEol(a, d, cycles, refMs);
    const lic = assessLicense(a, eol.cycle);
    const warnings = warning ? [...lic.warnings, warning] : lic.warnings;
    return [
      {
        slug: d.slug,
        autopsy: a,
        detected: d,
        licenseLabel: lic.label,
        licenseNote: lic.note,
        eol,
        warnings,
        swap: planSwap(a, eol, warnings, products, refMs),
      },
    ];
  });
}

export interface StackTotals {
  before: number;
  after: number;
}

export function stackTotals(items: StackItem[], acceptedSwaps: ReadonlySet<string>): StackTotals {
  let before = 0;
  let after = 0;
  for (const item of items) {
    before += item.warnings.length;
    after += item.swap && acceptedSwaps.has(item.slug) ? item.swap.warningsAfter.length : item.warnings.length;
  }
  return { before, after };
}

/** Accepted swaps in stack order. */
export function acceptedPlans(items: StackItem[], accepted: ReadonlySet<string>): SwapPlan[] {
  return items.flatMap((i) => (i.swap && accepted.has(i.slug) ? [i.swap] : []));
}

/** Detection result for tools picked by hand (no files behind them). */
export function detectedFromSlugs(slugs: string[]): DetectedTool[] {
  return slugs.map((slug) => ({ slug, evidence: [], pinned: null, unpinnedImage: false }));
}
