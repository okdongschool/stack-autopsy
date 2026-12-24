# 화면 측정 기록

- 측정일: 2026-12-25
- 대상: 로컬 빌드(`out/`) 25개 주소 전수 점검(`ego-browser`) 및 배포 완료 주소(`https://stack-autopsy.linda1476.workers.dev`, Version `20d92e5e-458f-420b-b977-fd7d42cbe5b5`) 실측 점검(Whale Chromium CDP) 완료.
- CSS 인라인: `scripts/inline-static-html.mjs`가 빌드된 스타일시트를 26개 정적 HTML `<head>`에 `<style data-inline-css="stack-autopsy">`로 인라인해 초기 HTML만으로 색상·타이포·모바일 반응형 규칙이 즉시 적용됩니다.

## 가로 넘침

사이트맵의 25개 주소를 폭마다 모두 열어 `scrollWidth - innerWidth`를 쟀습니다.

| 폭 | 연 페이지 | 넘친 페이지 |
|---:|---:|---:|
| 1440px | 25 | 0 |
| 800px | 25 | 0 |
| 390px | 25 | 0 |
| 320px | 25 | 0 |

- 390×844 첫 화면에서 `저장소 부검 실행` 버튼의 아래쪽 끝은 347px로, 스크롤 없이 보입니다.
- 버튼·입력칸·메뉴는 모두 높이 44px 이상입니다.
- 브라우저 콘솔 오류 0건.

## 첫 HTML (자바스크립트 실행 전)

25개 주소 모두 제목, `og:image`, GenRank.com 링크, `h1` 하나가 있고 본문이 숨겨져 있지 않습니다.

## 상태 전환

| 상황 | 결과 |
|---|---|
| 실제 저장소 조회 (`okdongschool/stack-autopsy`) | `ready`, 패키지 9개 버전 대조 |
| 없는 저장소 | `error`, 404 원인 안내와 다시 시도 |
| 의존성 파일이 없는 저장소 (`octocat/Hello-World`) | `empty`, 예시·붙여넣기 안내 |
| 응답이 없는 서버 | 2.5초에 `slow`, 9초에 `error`(시간 초과) |
| 요청 취소 | `idle`로 복귀 |
