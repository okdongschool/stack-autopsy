"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import type { ToolAutopsy } from "@/lib/types";

const BASKET_KEY = "stack-autopsy-basket-v1";

export function StackBasketClient({ autopsies }: { autopsies: ToolAutopsy[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(BASKET_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      setSelected(Array.isArray(parsed) ? parsed : []);
    } catch {
      setSelected([]);
    } finally {
      setHydrated(true);
    }
  }, []);

  const bySlug = useMemo(() => {
    const m: Record<string, ToolAutopsy> = {};
    for (const a of autopsies) m[a.tool.slug] = a;
    return m;
  }, [autopsies]);

  const items = selected.map((s) => bySlug[s]).filter(Boolean);

  function save(next: string[]) {
    setSelected(next);
    try {
      window.localStorage.setItem(BASKET_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }

  function buildAuditMarkdown() {
    const today = new Date().toISOString().slice(0, 10);
    const anyBoot = items.some((a) => a.is_bootstrap);
    const rows = items.map((a) => {
      const lic = a.ledger.github.license ?? "비공개/상용";
      const eol = a.ledger.eol.status === "ok" ? `최신 ${a.ledger.eol.latest_cycle}` : a.ledger.eol.status === "not_tracked" ? "해당 없음" : `조회 실패(${a.ledger.eol.status})`;
      const osv = a.ledger.osv.status === "ok" ? `${a.ledger.osv.total_advisories}건(참고)` : a.ledger.osv.status === "not_mapped" ? "해당 없음" : `조회 실패(${a.ledger.osv.status})`;
      return `| ${a.tool.name} | ${a.category.name_ko} | ${lic} | ${eol} | ${osv} | ${a.key_warnings.length}건 |`;
    });
    return `# 프로젝트 기술 스택 도입 전 점검표 (STACK-AUDIT)\n\n- 생성일: ${today}\n- 포함 도구: ${items.length}개\n- GenRank 상태: ${anyBoot ? "연동 전 예시 상태(순위 미포함)" : "실측"}\n\n| 도구 | 카테고리 | GitHub SPDX | 지원 주기 | OSV 누적 | 경고 |\n|---|---|---|---|---|---:|\n${rows.join("\n")}\n\n${items.map((a) => `## ${a.tool.name}\n- 라이선스: ${a.tool.official_license_note}\n- 경고: ${a.key_warnings.length > 0 ? a.key_warnings.join(" / ") : "특이 경고 없음"}\n- 과금: ${a.tool.official_pricing_url}\n- GenRank: ${a.category.category_url_ko}`).join("\n\n")}\n\n출처: GenRank.com · endoflife.date · OSV.dev · GitHub REST API\n`;
  }

  function downloadMarkdown() {
    const md = buildAuditMarkdown();
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "STACK-AUDIT.md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setFeedback("STACK-AUDIT.md 파일을 내려받았습니다.");
  }

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(buildAuditMarkdown());
      setFeedback("STACK-AUDIT.md 마크다운을 클립보드에 복사했습니다.");
    } catch {
      setFeedback("복사가 차단되어 파일 내려받기를 이용하세요.");
    }
  }

  if (!hydrated) {
    return (
      <p className="text-muted">
        브라우저에 저장된 스택 바구니를 확인하고 있습니다.
      </p>
    );
  }

  if (items.length === 0) {
    return (
      <section className="paste-panel">
        <p style={{ margin: "0 0 10px" }}>
          아직 담긴 도구가 없습니다. <Link href="/">부검실</Link>에서 도구를 담거나 아래 빠른 조합으로 바로 시작하세요.
        </p>
        <div className="action-bar">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => save(["postgresql", "redis", "docker", "grafana", "sentry"])}
          >
            기본 백엔드 5종 담기
          </button>
        </div>
      </section>
    );
  }

  return (
    <div>
      <div className="action-bar">
        <button type="button" className="btn btn-primary" onClick={copyMarkdown}>
          STACK-AUDIT.md 복사
        </button>
        <button type="button" className="btn btn-secondary" onClick={downloadMarkdown}>
          .md 파일 내려받기
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => save([])}>
          바구니 비우기
        </button>
      </div>
      {feedback ? <p className="inline-feedback" role="status">{feedback}</p> : null}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>도구</th>
              <th>카테고리</th>
              <th>GitHub SPDX</th>
              <th>지원 주기</th>
              <th className="num">OSV 누적</th>
              <th>경고</th>
              <th>관리</th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.tool.slug}>
                <td>
                  <Link href={`/tools/${a.tool.slug}`}>
                    <strong>{a.tool.name}</strong>
                  </Link>
                </td>
                <td>{a.category.name_ko}</td>
                <td className="mono">{a.ledger.github.license ?? "비공개/상용"}</td>
                <td className="mono">{a.ledger.eol.status === "ok" ? `최신 ${a.ledger.eol.latest_cycle}` : "해당 없음"}</td>
                <td className="num">{a.ledger.osv.status === "ok" ? a.ledger.osv.total_advisories : "-"}</td>
                <td>{a.key_warnings.length > 0 ? `${a.key_warnings.length}건` : "없음"}</td>
                <td>
                  <button
                    type="button"
                    className="chip"
                    onClick={() => save(selected.filter((s) => s !== a.tool.slug))}
                  >
                    빼기
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
