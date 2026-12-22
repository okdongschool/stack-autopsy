# Responsive & QA Audit (ego-browser real Chromium — LIVE Cloudflare)

- Checked at: `2026-12-22T14:22:51.278Z`
- Production URL: `https://stack-autopsy.linda1476.workers.dev`
- OG Image: HTTP `200`, `image/png`, `37,236` bytes

## SSR First-HTML Audit (No JS)
| Route | HTTP | Text Chars | `noindex` | `<title>` | `og:image` | `localhost` |
|---|---:|---:|---|---|---|---|
| `/` | 200 | 3113 | false | true | true | false |
| `/tools/postgresql` | 200 | 2224 | false | true | true | true |
| `/tools/grafana` | 200 | 2350 | false | true | true | false |
| `/tools/supabase` | 200 | 2059 | false | true | true | false |
| `/categories/software-development-databases` | 200 | 1127 | false | true | true | false |
| `/findings` | 200 | 2962 | false | true | true | false |
| `/stack` | 200 | 532 | false | true | true | false |
| `/robots.txt` | 200 | 87 | false | false | false | false |
| `/sitemap.xml` | 200 | 2446 | false | false | false | false |

## Viewport Overflow Audit
| Viewport | Inner W | Scroll W | Overflow px | Body Font | H1 |
|---|---:|---:|---:|---|---|
| `desktop-1440` | 1440 | 1425 | 0 | 16px | AI가 권한 개발 도구, 도입 전에 공식 원장으로 대조합니다. |
| `mobile-375` | 375 | 375 | 0 | 16px | AI가 권한 개발 도구, 도입 전에 공식 원장으로 대조합니다. |
| `mobile-320` | 320 | 320 | 0 | 16px | AI가 권한 개발 도구, 도입 전에 공식 원장으로 대조합니다. |

## Interactive E2E Results
- Empty paste error UI shown: `true`
- Paste extraction detected MongoDB & switched ledger: `true`
- Unrecognized candidate (`Fastify`) surfaced honestly: `true`
- `cursor` word false-positive guard active (3 tools = PostgreSQL, MongoDB, Grafana): `true`
- Stack Basket persisted across `/stack` navigation: `true` (overflow `0px`)
- `/findings` mobile overflow: `0px`
- `/tools/grafana` mobile overflow: `0px`
- `/categories/software-development-databases` mobile overflow: `0px`
- `GET /api/status` live_api + JSON content-type: `true` (`application/json; charset=utf-8`)
