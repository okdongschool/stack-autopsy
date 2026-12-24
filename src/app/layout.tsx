import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { getAllCategories, loadGenRankSnapshot } from "@/lib/data";
import { AppNav } from "@/components/AppNav";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://stack-autopsy.linda1476.workers.dev";
const TITLE = "스택 부검: AI가 권한 도구를 저장소에 넣기 전에";
const DESCRIPTION =
  "AI가 권한 개발 도구를 GitHub 저장소·package.json·docker-compose.yml에서 찾아 라이선스 제한, 지원 종료일, 보안 권고를 공식 원장과 대조하고 git diff 패치와 PR 차단 규칙을 만듭니다. 순위 출처: GenRank.com";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F6F3EC",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s | 스택 부검 (StackAutopsy)" },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "스택 부검 (StackAutopsy)",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/opengraph-image"],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/opengraph-image"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const snapshot = loadGenRankSnapshot();
  const firstCategoryKey = getAllCategories()[0]?.key ?? "software-development-databases";

  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard-dynamic-subset.min.css"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <a href="#main" className="skip-link">
          본문으로 건너뛰기
        </a>
        <header className="masthead">
          <div className="wrap masthead-row">
            <Link href="/" className="brand">
              스택 부검 <span>StackAutopsy</span>
            </Link>
            <AppNav firstCategoryKey={firstCategoryKey} placement="top" />
            <a className="edition" href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">
              출처: GenRank.com <span className="num">{snapshot.edition_week_ko} 주</span>
            </a>
          </div>
        </header>

        <main id="main">
          {snapshot.sync_mode === "bootstrap_sample" ? (
            <div className="wrap">
              <p className="notice" role="status">
                지금 보이는 GenRank 순위는 예시 값입니다. 지원 종료일·라이선스·보안 권고는 실제 원장 값이며, 내보내는 문서에서는 예시 순위를 뺍니다.
              </p>
            </div>
          ) : null}
          {children}
        </main>

        <footer className="footer">
          <div className="wrap footer-row">
            <div>
              <p>
                출처:{" "}
                <a href="https://www.genrank.com/ko-kr" rel="noopener noreferrer">
                  GenRank.com
                </a>{" "}
                {snapshot.edition_week_ko} 주 ({snapshot.edition_date_ko}),{" "}
                <a href="https://endoflife.date" rel="noopener noreferrer">
                  endoflife.date
                </a>
                ,{" "}
                <a href="https://osv.dev" rel="noopener noreferrer">
                  OSV.dev
                </a>
                , GitHub REST API
              </p>
              <p className="muted">AI 추천 순위는 제품의 품질이나 보안 순위가 아닙니다. 도입 전에 연결된 원문을 직접 확인하세요.</p>
            </div>
            <p className="footer-links">
              <a href="https://www.genrank.com/methodology?hl=ko" rel="noopener noreferrer">
                GenRank 측정 방법
              </a>
              <a href="https://www.genrank.com/data/api" rel="noopener noreferrer">
                GenRank API
              </a>
              <a href="https://github.com/okdongschool/stack-autopsy" rel="noopener noreferrer">
                소스 코드
              </a>
            </p>
          </div>
        </footer>
        <AppNav firstCategoryKey={firstCategoryKey} placement="bottom" />
      </body>
    </html>
  );
}
