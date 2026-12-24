import type { Metadata } from "next";
import { loadAllAutopsies } from "@/lib/autopsies";
import { loadEolCycles, loadGenRankSnapshot } from "@/lib/data";
import { StackBasketClient } from "@/components/StackBasketClient";

export const metadata: Metadata = {
  title: "내 스택: 지켜보는 저장소와 지원 종료 일정",
  description:
    "담아 둔 개발 도구들의 GenRank 순위·라이선스·지원 주기(EOL)·OSV 누적 권고를 하나의 STACK-AUDIT.md 파일과 EOL 캘린더(.ics)로 내보냅니다.",
  alternates: {
    canonical: "/stack",
  },
  openGraph: {
    title: "내 스택: 지켜보는 저장소와 지원 종료 일정 | 스택 부검",
    description:
      "내 프로젝트 스택의 EOL 임박 알림, 라이선스 경고, STACK-AUDIT.md 통합 점검표 내보내기.",
    images: ["/stack/opengraph-image"],
  },
  twitter: {
    card: "summary_large_image",
    title: "내 스택 | 스택 부검",
    images: ["/stack/opengraph-image"],
  },
};

export default function StackPage() {
  return (
    <div className="wrap">
      <section className="page-head">
        <h1>내 스택</h1>
        <p>지켜보는 저장소와 도구입니다. 이 브라우저에만 저장하고 서버로 보내지 않습니다.</p>
      </section>
      <StackBasketClient
        autopsies={loadAllAutopsies()}
        products={loadEolCycles().products}
        week={loadGenRankSnapshot().edition_week_ko}
      />
    </div>
  );
}
