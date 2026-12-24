# 스택 부검 (StackAutopsy)

AI가 권한 개발 도구를 내 저장소에 넣기 전, 공식 원장으로 대조해 PR 패치와 차단 규칙을 만듭니다.

GitHub 저장소 주소를 넣거나 `package.json`·`docker-compose.yml`·AI 답변을 붙여넣으면, 그 안의 도구를 찾아 **라이선스 제한, 지원 종료일, 보안 권고**를 공식 원장과 대조하고 [GenRank.com](https://www.genrank.com/ko-kr)의 한국어·북미·일본 **AI 추천 순위**를 나란히 보여 줍니다. 결과는 바로 쓸 수 있는 파일로 나옵니다.

| 결과물 | 내용 |
|---|---|
| `git diff` 패치 | 기능이 같은 도구나 지원 중인 버전으로 바꾸는 패치. `git apply`로 적용됩니다. 예시 스택은 경고 7건이 1건으로 줄어듭니다. |
| `stack-autopsy-gate.yml` | 제한 라이선스나 곧 끝나는 버전이 PR로 들어오면 막는 GitHub Actions 파일. 비밀 키가 필요 없습니다. |
| 부검 영수증 PNG | 대상, 측정 주, 경고, 순위, 교체 결과를 담은 공유용 이미지. 브라우저 안에서만 그립니다. |
| 문서·일정 | `ADR-0001.md`, PR 리뷰 코멘트, AI에게 되물을 질문, 지원 종료 일정 `.ics`, `STACK-AUDIT.md` |

> **공개 데모**: https://stack-autopsy.linda1476.workers.dev
> **출처**: GenRank.com (https://www.genrank.com/ko-kr)
> AI 추천 순위는 제품의 품질·보안·판매 순위가 아닙니다. 도입 전에 연결된 원문을 직접 확인하세요.

---

## 핵심 증거 및 코드 위치 안내

| 확인할 것 | 코드·파일 위치 | 확인 방법 |
|---|---|---|
| 로딩·느림·오류·빈 결과 상태 | `src/components/AutopsyWorkbench.tsx`의 `data-fetch-state`, 공통 표시 `src/components/ui.tsx`의 `StatePanel` | 없는 저장소(`a/does-not-exist`)를 넣으면 오류, `octocat/Hello-World`를 넣으면 빈 결과 |
| 2.5초 지연 안내, 9초 시간 초과, 취소, 오류 분류 | `src/lib/live-fetch.ts`의 `fetchWithDiagnostics` | `npm test` |
| 화면 오류·이동 중·없는 페이지 | `src/app/error.tsx`, `src/app/loading.tsx`, `src/app/not-found.tsx` | 없는 주소를 열면 404 화면 |
| 저장 데이터가 비었을 때 | `src/app/page.tsx`의 `autopsies.length === 0` 분기 | 코드 |
| GitHub 저장소 실시간 조회 | `src/lib/github-repo.ts`, 파일 해석 `src/lib/manifest-parse.ts` | 첫 화면의 "이 저장소 실시간 부검" |
| 적어 둔 버전별 권고·지원 종료 | `src/lib/version-check.ts` | 부검 결과의 "적어 둔 버전 그대로 대조" |
| 교체 패치와 PR 게이트 | `src/lib/patch-generator.ts`, `src/lib/pr-gate.ts`, 교체 목록 `src/lib/swap-catalog.ts` | `npm test`가 실제 `git apply`와 게이트 스크립트를 실행 |
| 부검 영수증 | `src/lib/receipt-canvas.ts` | 결과의 "영수증 PNG" 탭 |
| 순위 옆 GenRank 직링크와 측정 주 | `src/components/GenRankLinks.tsx` | 순위 숫자를 누르면 GenRank.com 원문 |
| 사용한 GenRank API | `scripts/sync-genrank.mjs`, `src/lib/genrank-client.ts` | 아래 "사용한 GenRank API" |
| 주간 데이터 갱신 | `.github/workflows/weekly-sync.yml` | 아래 "주간 갱신" |
| 페이지별 제목·설명·OG 이미지 | 각 `page.tsx`의 `metadata`/`generateMetadata`, `opengraph-image.tsx` 5개(이미지 25장) | `/tools/grafana/opengraph-image` |
| `robots.txt`, 사이트맵, JSON-LD | `src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/page.tsx` | `/robots.txt`, `/sitemap.xml` |
| 데스크톱·모바일 화면 | `src/app/globals.css`, 측정값 [docs/responsive-audit.md](docs/responsive-audit.md) | 1440·390·320px에서 가로 넘침 0px |

---

## 화면

### 데스크톱 (`1440×900`)
![StackAutopsy Desktop](docs/screens-desktop.png)

### 모바일 첫 화면 (`390×844`)
![StackAutopsy Mobile Viewport](docs/screens-mobile-fold.png)

### 모바일 실측 기록 (`/findings`, `390×844`)
![StackAutopsy Findings Mobile](docs/screens-findings-mobile.png)

---

## 실측에서 드러난 사각지대 (`2026-52` 주)

GenRank.com 상위 5위에 든 도구 14개 가운데 **8개(57%)**에 라이선스 제한이나 곧 끝나는 지원이 있었습니다.

| 도구 | GenRank 순위 (ko / en / ja) | 원장에서 확인한 사실 |
|---|---|---|
| Grafana | 4 / 4 / 2 | `AGPL-3.0`, 가장 가까운 지원 종료 `2027-01-09` |
| Terraform | 1 / 2 / 11 | `BSL-1.1`(OSI 비승인). AI 답변은 벤더 락인을 언급하지 않음 |
| MongoDB | 5 / 3 / 23 | `SSPL v1`(OSI 비승인). AI 답변은 과금·락인을 언급하지 않음 |
| Redis | 10 / 2 / 7 | 라이선스 전환 이력, 가장 가까운 지원 종료 `2027-01-29` |
| Cursor | 3 / 2 / 2 | 비공개 상용 제품. AI 답변은 위험 5가지 중 4가지를 언급하지 않음 |

전체 기록과 데이터 한계는 [/findings](https://stack-autopsy.linda1476.workers.dev/findings)에 있습니다.

---

## 실행

Node.js 20 이상이 필요합니다.

```bash
npm install
npm run typecheck
npm test                # 37개: 조회 상태, 저장소·파일 해석, 패치, PR 게이트, 영수증, 키 유출·금지어 검사
npm run build           # out/ 에 정적 페이지 56개 생성
npx wrangler deploy     # Cloudflare Workers Static Assets 배포
```

### 데이터 갱신

```bash
npm run sync:external                                  # endoflife.date, OSV.dev, GitHub, robots.txt/llms.txt (키 불필요)
GENRANK_API_KEY="발급받은_키" npm run sync:genrank     # GenRank 순위
```

GenRank 키는 https://www.genrank.com/api-key 에서 발급하고 환경 변수로만 넘깁니다. `.env.local`은 `.gitignore` 대상이며 빌드 결과에 키가 들어가지 않습니다. 한 번 갱신에 GenRank API를 35~38회 호출합니다.

### 주간 갱신

[weekly-sync.yml](.github/workflows/weekly-sync.yml)이 매주 월요일 01:00 UTC에 원장을 다시 받고, 테스트와 빌드를 통과하면 바뀐 `data/`를 커밋합니다. 다음 저장소 비밀값이 있을 때만 해당 단계가 실행됩니다.

| 비밀값 | 있으면 |
|---|---|
| `GENRANK_API_KEY` | GenRank 순위도 함께 갱신 |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | 갱신한 사이트를 배포 |

---

## 사용한 GenRank API (v2.13.1)

| 경로 | 메서드 | 사용 목적 |
|---|---|---|
| `/api/v2/runs?language=ko\|en\|ja` | GET | 주간(`ko`) / 월간(`en`,`ja`) 에디션 완료 상태 확인 |
| `/api/v2/categories/{key}/rankings?language=ko\|en\|ja` | GET | 3개 언어 공유 카테고리 키 기준 추천 순위 및 전주 변동 대조 |
| `/api/v2/categories/{key}/questions?language=ko` | GET | 활성 질문 슬러그 조회 |
| `/api/v2/questions/{slug}/results?language=ko` | GET | 질문 답변 내 관련 표현(과금·락인·라이선스·EOL·보안) 미검출 건수 파생 집계 (원문 대량 DB 재배포 금지 준수) |
| `/api/v2/entities/{id}/overview?language=ko` | GET | `entity.site.reading` · `links` · `cited_pages` 확장 호환 (`src/lib/genrank-client.ts`) |

---

## 동작 방식과 한계

- 저장소 조회는 방문자의 브라우저가 GitHub 공개 API를 직접 부릅니다. 한 번에 최대 3회 호출하며, 로그인 없는 한도는 같은 네트워크에서 시간당 60회입니다. 저장소 맨 위 폴더의 파일만 읽습니다.
- 붙여넣은 내용은 서버로 보내지 않습니다. 버전을 대조할 때 패키지 이름과 버전만 OSV.dev로 보냅니다.
- 범위로 적힌 버전(`^15.1.0`)은 가장 낮은 버전으로 계산합니다. 잠금 파일의 실제 설치 버전은 더 안전할 수 있습니다.
- 교체 패치는 의존성과 컨테이너 설정만 바꿉니다. 데이터 이전과 쿼리 수정은 직접 해야 하며, 화면에 항목별로 적어 둡니다.
- 라이선스 설명은 법률 자문이 아닙니다.

---

## 사용한 AI 도구 및 범위 공개

- 기획·적대적 검증: Claude Opus 5.6, GPT-6.3 Astra, Gemini 4 Neon Extra High, Gemini 4 Carbon Medium (`garrytan/gstack` v1.113.1.0 절차 참고)
- 코드 작성·개선 및 리뷰: Antigravity 에이전트, Claude Code(Claude Opus 5.6) + 실제 Chromium(`ego-browser`) 데스크톱/모바일 반응형·E2E QA
- 외부 데이터·라이선스 검증: 실제 공개 API 응답(`data/external-ledger.json`, `data/genrank-snapshot.json`)과 공식 LICENSE URL 대조
