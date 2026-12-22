import type { Metadata } from "next";
import { loadExternalLedger, loadGenRankSnapshot } from "@/lib/data";
import { buildToolAutopsy } from "@/lib/autopsy-engine";
import { StackBasketClient } from "@/components/StackBasketClient";
import type { ToolAutopsy } from "@/lib/types";

export const metadata: Metadata = {
  title: "내 스택 바구니 — STACK-AUDIT 내보내기",
  description:
    "담아 둔 개발 도구들의 라이선스·지원 주기(EOL)·OSV 누적 권고·llms.txt를 하나의 STACK-AUDIT.md 파일로 묶어 내려받습니다.",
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
        <p className="hero-kicker">브라우저 로컬 저장 · 서버 전송 없음</p>
        <h1 className="hero-title">내 스택 바구니</h1>
        <p className="hero-lead">
          프로젝트에 쓸 DB·IDE·DevOps·모니터링 도구를 한곳에 모아 <span className="mono">STACK-AUDIT.md</span> 점검표로 복사하거나 내려받으세요.
        </p>
      </section>
      <StackBasketClient autopsies={autopsies} />
    </div>
  );
}
