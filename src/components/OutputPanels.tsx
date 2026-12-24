"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { SITE_URL, generateIcsCalendar, generateStackAuditMarkdown } from "@/lib/autopsy-engine";
import { GATE_FILE_NAME, buildSafeSwapPatch, gateRulesForStack, generateGateWorkflow } from "@/lib/patch-generator";
import { buildReceipt, drawReceipt, receiptToBlob } from "@/lib/receipt-canvas";
import type { ManifestFile } from "@/lib/manifest-parse";
import type { StackItem, StackTotals, SwapPlan } from "@/lib/stack-assess";
import type { ToolAutopsy } from "@/lib/types";
import { SWAP_KIND_LABEL, SWAP_VERIFIED_DATE } from "@/lib/swap-catalog";
import { RankLinks } from "./GenRankLinks";
import { ToolActions } from "./ToolActions";
import { CopyButton, DownloadButton, Icon, downloadBlob } from "./ui";

/* ---------- terminal diff ---------- */

export function DiffView({ diff, label }: { diff: string; label: string }) {
  return (
    <pre className="diff" aria-label={label} tabIndex={0}>
      {diff
        .replace(/\n$/, "")
        .split("\n")
        .map((line, i) => {
          const kind = /^(diff |---|\+\+\+)/.test(line)
            ? "file"
            : line.startsWith("@@")
            ? "hunk"
            : line.startsWith("+")
            ? "add"
            : line.startsWith("-")
            ? "del"
            : "ctx";
          return (
            <span key={i} className={`dl dl-${kind}`}>
              {line || " "}
              {"\n"}
            </span>
          );
        })}
    </pre>
  );
}

/* ---------- 1. git diff patch ---------- */

export function PatchPanel({
  items,
  bySlug,
  files,
  isBaseline,
  plans,
  accepted,
  onToggle,
  onToggleAll,
  totals,
  week,
  flaggedVersions,
}: {
  items: StackItem[];
  bySlug: Record<string, ToolAutopsy>;
  files: ManifestFile[];
  /** True when the compose file was made up from a hand-picked stack */
  isBaseline: boolean;
  plans: SwapPlan[];
  accepted: ReadonlySet<string>;
  onToggle: (slug: string) => void;
  onToggleAll: () => void;
  totals: StackTotals;
  week: string;
  flaggedVersions: number;
}) {
  const patch = useMemo(() => buildSafeSwapPatch(files, plans), [files, plans]);
  const swappable = items.filter((i) => i.swap);

  if (swappable.length === 0) {
    return (
      <p className="panel-empty">
        {totals.before === 0 && flaggedVersions > 0
          ? `다른 도구로 바꿀 것은 없습니다. 위에서 권고가 나온 패키지 ${flaggedVersions}개는 도구를 바꾸지 않고 버전만 올리면 됩니다.`
          : totals.before === 0
          ? "라이선스 제한이나 곧 끝나는 버전이 없어 바꿀 것이 없습니다. PR 게이트를 넣어 두면 앞으로 들어오는 것도 막을 수 있습니다."
          : "경고는 있지만 기능이 같은 교체 후보를 확인하지 못했습니다. 문서 탭에서 검토 기록을 남겨 두세요."}
      </p>
    );
  }

  return (
    <div className="patch">
      <div className="swap-col">
        <div className="swap-head">
          <p className="delta" aria-live="polite">
            <span className="num">{totals.before}건</span>
            <span aria-hidden="true"> → </span>
            <span className="sr-only">에서 </span>
            <span className={totals.after < totals.before ? "num num-pine" : "num"}>{totals.after}건</span>
          </p>
          <label className="check check-all">
            <input type="checkbox" checked={accepted.size === swappable.length} onChange={onToggleAll} />
            <span>교체 모두 적용</span>
          </label>
        </div>
        <ul className="swaps">
          {swappable.map((item) => {
            const s = item.swap!;
            const target = s.targetSlug && s.kind !== "upgrade" ? bySlug[s.targetSlug] : undefined;
            return (
              <li key={item.slug}>
                <label className="check">
                  <input type="checkbox" checked={accepted.has(item.slug)} onChange={() => onToggle(item.slug)} />
                  <span className="swap-name">
                    {s.kind === "upgrade" ? (
                      <>
                        {s.fromName} {item.eol.cycle ?? ""} → <strong>{s.targetCycle}</strong>
                      </>
                    ) : (
                      <>
                        {s.fromName} → <strong>{s.toName}</strong>
                      </>
                    )}
                  </span>
                  <span className={`kind kind-${s.kind}`}>{SWAP_KIND_LABEL[s.kind]}</span>
                </label>
                <p className="swap-meta">
                  <a href={s.licenseUrl} rel="noopener noreferrer">
                    {s.license}
                  </a>
                  {s.targetCycle ? `, ${s.targetCycle} 지원 ${s.targetEol ? `${s.targetEol}까지` : "종료일 미정"}` : ""}
                </p>
                <p className="swap-note">{s.effort}</p>
                {!s.image && !s.npm ? <p className="swap-note">바뀌는 파일은 없습니다.</p> : null}
                {target ? (
                  <p className="swap-meta">
                    <span className="muted">GenRank 검증 대안:</span>{" "}
                    <RankLinks ranks={target.tool.ranks} week={week} />
                    {target.tool.ranks.ko.rank === 1 &&
                    target.tool.ranks.en.rank === 1 &&
                    target.tool.ranks.ja.rank === 1 ? (
                      <span className="num-pine"> · 3개 언어 만장일치 1위</span>
                    ) : null}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        <p className="fine">교체 후보의 라이선스와 이미지 태그는 {SWAP_VERIFIED_DATE}에 원문에서 확인했습니다.</p>
      </div>

      <div className="diff-col">
        {patch.diff ? (
          <>
            <div className="diff-bar">
              <span>
                {patch.files.map((f) => (
                  <span key={f.path} className="diff-file">
                    {f.path} <b className="plus">+{f.added}</b> <b className="minus">-{f.removed}</b>
                  </span>
                ))}
              </span>
            </div>
            <DiffView diff={patch.diff} label="교체 패치 git diff" />
            <div className="actions">
              <CopyButton primary text={patch.diff} label="git diff 복사" />
              <DownloadButton content={patch.diff} filename="stack-autopsy.patch" mime="text/x-patch" label=".patch 저장" />
            </div>
            <p className="fine">
              {isBaseline
                ? "직접 고른 조합이라 예시 docker-compose.yml을 기준으로 만들었습니다. 저장소 주소나 파일을 넣으면 실제 줄에 맞춘 패치가 나옵니다."
                : "저장소 맨 위 폴더에서 git apply stack-autopsy.patch 로 적용됩니다."}
            </p>
          </>
        ) : (
          <p className="panel-empty">
            {plans.length === 0
              ? "왼쪽에서 적용할 교체를 고르면 패치가 만들어집니다."
              : "고른 교체는 파일에 고칠 줄이 없습니다. 클라이언트 패키지는 그대로 쓰고, 서버를 띄우는 쪽에서 바꾸면 됩니다."}
          </p>
        )}
        {patch.notes.length > 0 ? (
          <ul className="notes">
            {patch.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- 2. PR gate ---------- */

const EOL_CHOICES = [30, 60, 90, 120];

export function GatePanel({ slugs }: { slugs: string[] }) {
  const [eolDays, setEolDays] = useState(90);
  const [strict, setStrict] = useState(false);
  const rules = gateRulesForStack(slugs);
  const yaml = useMemo(
    () => generateGateWorkflow({ slugs, eolDays, strict, siteUrl: SITE_URL }),
    [slugs, eolDays, strict]
  );

  return (
    <div className="gate">
      <div className="gate-side">
        <p className="lead-sm">
          이 파일을 저장소에 넣으면 PR이 열릴 때마다 제한 라이선스와 곧 끝나는 버전을 막습니다. 매주 월요일에는 지원 종료일을 다시 확인합니다.
        </p>
        <dl className="facts">
          <div>
            <dt>저장 위치</dt>
            <dd className="mono">.github/workflows/{GATE_FILE_NAME}</dd>
          </div>
          <div>
            <dt>이 스택에서 감시</dt>
            <dd>{rules.length > 0 ? rules.map((r) => `${r.tool} ${r.license}`).join(", ") : "라이선스 경고 도구 없음"}</dd>
          </div>
        </dl>
        <div className="gate-options">
          <label>
            지원 종료 며칠 전부터 막을까요{" "}
            <select className="field field-select" value={eolDays} onChange={(e) => setEolDays(Number(e.target.value))}>
              {EOL_CHOICES.map((d) => (
                <option key={d} value={d}>
                  {d}일
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={strict} onChange={(e) => setStrict(e.target.checked)} />
            <span>이미 있던 항목도 실패로 처리</span>
          </label>
        </div>
        <div className="actions">
          <CopyButton primary text={yaml} label="YAML 복사" />
          <DownloadButton content={yaml} filename={GATE_FILE_NAME} mime="text/yaml" label=".yml 내려받기" />
        </div>
        <p className="fine">비밀 키가 필요 없고 저장소 읽기 권한만 씁니다.</p>
      </div>
      <pre className="diff diff-tall" tabIndex={0} aria-label="GitHub Actions 워크플로">
        {yaml}
      </pre>
    </div>
  );
}

/* ---------- 3. receipt PNG ---------- */

export function ReceiptPanel({
  target,
  sources,
  week,
  items,
  plans,
  totals,
}: {
  target: string;
  sources: string[];
  week: string;
  items: StackItem[];
  plans: SwapPlan[];
  totals: StackTotals;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const model = buildReceipt({
      target,
      sources,
      week,
      items,
      plans,
      before: totals.before,
      after: totals.after,
      issuedAt: new Date(),
    });
    let cancelled = false;
    const draw = () => {
      if (cancelled) return;
      try {
        drawReceipt(canvas, model);
      } catch (err) {
        setMessage(err instanceof Error ? err.message : "영수증을 그리지 못했습니다.");
      }
    };
    draw();
    // Redraw once the Korean web font subset for these characters has arrived.
    const sample = JSON.stringify(model) + "스택 부검 영수증";
    Promise.all([document.fonts.load("400 14px Pretendard", sample), document.fonts.load("700 26px Pretendard", sample)])
      .then(draw)
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [target, sources, week, items, plans, totals.before, totals.after]);

  async function withBlob(action: (blob: Blob) => void | Promise<void>, ok: string, fail: string) {
    try {
      await action(await receiptToBlob(canvasRef.current!));
      setMessage(ok);
    } catch {
      setMessage(fail);
    }
  }

  const fileName = `stack-autopsy-${target.replace(/[^\w가-힣.-]+/g, "-")}-${week}.png`;
  return (
    <div className="receipt">
      <div className="receipt-frame">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`${target} 부검 영수증. 경고 ${totals.before}건, 교체 후 ${totals.after}건. 출처 GenRank.com ${week} 주`}
        />
      </div>
      <div className="receipt-side">
        <p className="lead-sm">Slack, Notion, PR 본문에 그대로 붙일 수 있는 이미지입니다. 브라우저 안에서만 그리고 서버로 보내지 않습니다.</p>
        <div className="actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => withBlob((b) => downloadBlob(b, fileName), "PNG를 저장했습니다.", "PNG를 만들지 못했습니다.")}
          >
            <Icon name="download" />
            부검 영수증 PNG 저장
          </button>
          <button
            type="button"
            className="btn"
            onClick={() =>
              withBlob(
                (b) => navigator.clipboard.write([new ClipboardItem({ "image/png": b })]),
                "이미지를 복사했습니다. 붙여넣기 하세요.",
                "이 브라우저에서는 이미지 복사가 막혀 있습니다. PNG 저장을 이용하세요."
              )
            }
          >
            <Icon name="copy" />
            이미지 복사
          </button>
        </div>
        <p className="fine" role="status">
          {message}
        </p>
      </div>
    </div>
  );
}

/* ---------- 4. documents ---------- */

export function DocsPanel({ items }: { items: StackItem[] }) {
  const ranked = useMemo(() => [...items].sort((a, b) => b.warnings.length - a.warnings.length), [items]);
  const [slug, setSlug] = useState(ranked[0]?.slug ?? "");
  const selected = ranked.find((i) => i.slug === slug) ?? ranked[0];
  // Reminders follow the version that is actually pinned, not the product's nearest date.
  const datedAutopsies = useMemo(
    () =>
      items.map((i) => ({
        ...i.autopsy,
        ledger: { ...i.autopsy.ledger, eol: { ...i.autopsy.ledger.eol, nearest_active_eol_date: i.eol.date } },
      })),
    [items]
  );
  if (!selected) return null;

  return (
    <div>
      <div className="actions actions-top">
        <DownloadButton
          content={() => generateIcsCalendar(datedAutopsies)}
          filename="stack-autopsy-eol.ics"
          mime="text/calendar"
          label={`${items.length}개 지원 종료 일정 .ics`}
        />
        <DownloadButton
          content={() => generateStackAuditMarkdown(items.map((i) => i.autopsy))}
          filename="STACK-AUDIT.md"
          mime="text/markdown"
          label="전체 점검표 .md"
        />
      </div>
      <div className="doc-pick">
        <label htmlFor="doc-tool">문서를 만들 도구</label>
        <select id="doc-tool" className="field field-select" value={selected.slug} onChange={(e) => setSlug(e.target.value)}>
          {ranked.map((i) => (
            <option key={i.slug} value={i.slug}>
              {i.autopsy.tool.name} (경고 {i.warnings.length}건)
            </option>
          ))}
        </select>
        <Link href={`/tools/${selected.slug}`}>{selected.autopsy.tool.name} 상세 근거</Link>
      </div>
      <ToolActions key={selected.slug} autopsy={selected.autopsy} />
    </div>
  );
}
