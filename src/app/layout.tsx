import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { getAllCategories, loadGenRankSnapshot } from "@/lib/data";
import { HeaderTitle, SideMenu } from "@/components/AppNav";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://stack-autopsy.linda1476.workers.dev";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f5f0",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "도입 전 3분 — 스택 부검 (StackAutopsy)",
    template: "%s | 스택 부검 (StackAutopsy)",
  },
  description:
    "AI가 권한 개발 도구를 도입·결재하기 직전, GenRank.com 지수와 endoflife.date·OSV.dev·GitHub 공식 원장으로 지원 주기·라이선스·취약점 권고를 교차 확인하고 팀 ADR 문서를 만듭니다.",
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "스택 부검 (StackAutopsy)",
    title: "도입 전 3분 — 스택 부검 (StackAutopsy)",
    description:
      "AI가 권한 개발 도구를 도입하기 직전, 공식 원장으로 지원 주기·라이선스·취약점·언어별 추천 차이를 대조합니다.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const snapshot = loadGenRankSnapshot();
  const isBootstrap = snapshot.sync_mode === "bootstrap_sample";

  const categories = getAllCategories().map((c) => ({ key: c.key, name_ko: c.name_ko }));

  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard-dynamic-subset.min.css"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <div className="app">
          <aside className="sidebar">
            <Link href="/" className="brand-mark">
              <span>스택 부검</span>
              <span className="brand-sub">StackAutopsy</span>
            </Link>
            <SideMenu categories={categories} />
          </aside>

          <div className="app-column">
            <header className="app-header">
              <HeaderTitle categories={categories} />
              <span className="app-header-meta">측정 기준 {snapshot.edition_date_ko}</span>
            </header>

            <main className="page-main">
              <div className="shell">
                {isBootstrap ? (
                  <div className="notice" role="status">
                    <strong>데이터 상태 안내:</strong> 외부 원장(endoflife.date · OSV.dev · GitHub · robots.txt)은{" "}
                    <span className="mono">{snapshot.edition_date_ko}</span> 기준 실시간 실측치입니다. GenRank 지수 순위·답변 표현 수치는{" "}
                    <span className="mono">GENRANK_API_KEY</span> 연동 전 예시 상태(<span className="mono">bootstrap_sample</span>)이며, 내보내는 ADR 문서에는 자동으로 제외됩니다.
                  </div>
                ) : (
                  <div className="notice" role="status">
                    <strong>실측 기준:</strong> GenRank {snapshot.edition_week_ko} 주 ({snapshot.edition_date_ko}, {snapshot.methodology_version}) · 외부 공개 원장 동기화 완료
                    {snapshot.stale_header ? ` · 캐시 응답 시각: ${snapshot.stale_header}` : ""}
                  </div>
                )}
              </div>
              {children}
            </main>

            <footer className="site-footer">
              <div className="shell footer-grid">
                <div>
                  <div>
                    <strong>출처: GenRank.com</strong> (<a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">genrank.com/ko-kr</a>) · endoflife.date · OSV.dev · GitHub REST API
                  </div>
                  <div>
                    AI 추천 순위는 제품의 품질·보안·판매 순위가 아니며, 모든 판정은 연결된 1차 원문 기준으로 직접 확인해야 합니다.
                  </div>
                </div>
                <div className="footer-links">
                  <Link href="/findings">데이터 한계·실측</Link>
                  <Link href="/stack">스택 바구니</Link>
                  <a href="https://www.genrank.com/data/api" rel="noopener noreferrer">API 문서</a>
                  <a href="https://www.genrank.com/methodology?hl=ko" rel="noopener noreferrer">방법론</a>
                </div>
              </div>
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
