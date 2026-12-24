import Link from "next/link";
import { formatDday } from "@/lib/eol-cycles";
import type { StackItem } from "@/lib/stack-assess";
import { OmissionLink, RankLinks } from "./GenRankLinks";

/** The one comparison table: autopsy results, category pages and the saved stack. */
export function LedgerTable({
  items,
  week,
  onRemove,
}: {
  items: StackItem[];
  week: string;
  onRemove?: (slug: string) => void;
}) {
  const sorted = [...items].sort((a, b) => b.warnings.length - a.warnings.length);
  return (
    <table className="ledger">
        <thead>
          <tr>
            <th scope="col">도구와 발견 위치</th>
            <th scope="col">라이선스</th>
            <th scope="col">지원 종료</th>
            <th scope="col">보안 권고</th>
            <th scope="col">GenRank AI 추천 순위</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((i) => {
            const { tool, ledger, category } = i.autopsy;
            const licenseRisk = i.warnings.some((w) => w.kind === "license");
            const eolRisk = i.warnings.some((w) => w.kind === "eol");
            const where = i.detected.evidence[0];
            return (
              <tr key={i.slug}>
                <th scope="row">
                  <Link href={`/tools/${i.slug}`} className="tool-name">
                    {tool.name}
                  </Link>
                  {where ? (
                    <span className="where">
                      {where.path}
                      {where.line ? `:${where.line}` : ""}
                      {where.line ? <code>{where.text}</code> : null}
                      {i.detected.evidence.length > 1 ? ` 외 ${i.detected.evidence.length - 1}곳` : ""}
                    </span>
                  ) : null}
                  {onRemove ? (
                    <button type="button" className="link-btn" onClick={() => onRemove(i.slug)} aria-label={`${tool.name} 빼기`}>
                      빼기
                    </button>
                  ) : null}
                </th>
                <td data-label="라이선스">
                  <a href={tool.official_license_url} rel="noopener noreferrer" className={licenseRisk ? "num-risk" : undefined}>
                    {i.licenseLabel}
                  </a>
                  {i.licenseNote ? <small>{i.licenseNote}</small> : null}
                  {licenseRisk ? <small>제한 조건 확인 필요</small> : null}
                </td>
                <td data-label="지원 종료">
                  <span className={eolRisk ? "num num-ochre" : "num"}>
                    {ledger.eol.source_url ? (
                      <a href={ledger.eol.source_url} rel="noopener noreferrer">
                        {i.eol.label}
                      </a>
                    ) : (
                      i.eol.label
                    )}
                    {i.eol.days !== null ? ` ${formatDday(i.eol.days)}` : ""}
                  </span>
                  <small>
                    {i.eol.cycle
                      ? `${i.eol.cycle} 버전 기준`
                      : i.eol.date
                      ? "버전을 몰라 가장 가까운 종료일로 계산"
                      : null}
                  </small>
                </td>
                <td data-label="보안 권고">
                  {ledger.osv.status === "ok" && ledger.osv.source_url ? (
                    <a href={ledger.osv.source_url} rel="noopener noreferrer" className="num">
                      누적 {ledger.osv.total_advisories ?? 0}건
                    </a>
                  ) : (
                    <span className="muted">대조 대상 아님</span>
                  )}
                </td>
                <td data-label="AI 추천 순위">
                  <RankLinks ranks={tool.ranks} week={week} />
                  <small>
                    <OmissionLink tool={tool} category={category} week={week} />
                  </small>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
  );
}
