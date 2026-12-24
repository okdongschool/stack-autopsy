import type { Metadata } from "next";
import { loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildToolAutopsy } from "@/lib/autopsy-engine";
import { StackBasketClient } from "@/components/StackBasketClient";
import type { ToolAutopsy } from "@/lib/types";

export const metadata: Metadata = {
  title: "내 스택 워치 — STACK-AUDIT & EOL 캘린더",
  description:
    "담아 둔 개발 도구들의 GenRank 순위·라이선스·지원 주기(EOL)·OSV 누적 권고를 하나의 STACK-AUDIT.md 파일과 EOL 캘린더(.ics)로 내보냅니다.",
  alternates: {
    canonical: "/stack",
  },
  openGraph: {
    title: "내 스택 워치 — STACK-AUDIT & EOL 캘린더 | 스택 부검",
    description:
      "내 프로젝트 스택의 EOL 임박 알림, 라이선스 경고, STACK-AUDIT.md 통합 점검표 내보내기.",
    images: ["/stack/opengraph-image"],
  },
  twitter: {
    card: "summary_large_image",
    title: "내 스택 워치 | 스택 부검",
    images: ["/stack/opengraph-image"],
  },
};

export default function StackPage() {
  const snapshot = loadGenRankSnapshot();
  const ledger = loadExternalLedger();
  const autopsies = Object.keys(snapshot.tools)
    .map((slug) => buildToolAutopsy(slug, snapshot, ledger))
    .filter((x): x is ToolAutopsy => Boolean(x));

  return (
    <div className="shell">
      <section className="hero-block">
        <p className="hero-kicker">
          브라우저 로컬 저장 · 서버 전송 없음 · 기준 {snapshot.edition_week_ko} 주 ({snapshot.edition_date_ko})
        </p>
        <h1 className="hero-title">내 스택 워치</h1>
        <p className="hero-lead">
          프로젝트에 쓰는 DB·IDE·DevOps·모니터링 도구를 모아 <span className="mono">STACK-AUDIT.md</span> 점검표와 EOL 재검토 캘린더(<span className="mono">.ics</span>)로 내려받으세요.
        </p>
      </section>
      <StackBasketClient autopsies={autopsies} />
    </div>
  );
}
