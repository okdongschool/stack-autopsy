# Responsive & QA Audit (ego-browser real Chromium — LIVE Cloudflare)

- Checked at: `2026-12-24T12:08:18Z`
- Production URL: `https://stack-autopsy.linda1476.workers.dev`
- Console / Runtime Errors: `0`

## SSR First-HTML Audit (No JS)
| Route | HTTP | Bytes | `noindex` | `<title>` | `og:image` | `GenRank.com` |
|---|---:|---:|---|---|---|---|
| `/` | 200 | 230,216 | false | true | true | true |
| `/tools/grafana` | 200 | 54,079 | false | true | true | true |
| `/tools/terraform` | 200 | 53,971 | false | true | true | true |
| `/tools/postgresql` | 200 | 50,824 | false | true | true | true |
| `/categories/software-development-databases` | 200 | 31,751 | false | true | true | true |
| `/findings` | 200 | 64,398 | false | true | true | true |
| `/stack` | 200 | 187,575 | false | true | true | true |
| `/robots.txt` | 200 | 89 | false | - | - | - |
| `/sitemap.xml` | 200 | 4,782 | false | - | - | - |

## Per-Page OG Images Audit (Custom Static PNGs)
| Route | HTTP | Content-Type | Bytes |
|---|---:|---|---:|
| `/opengraph-image` | 200 | `image/png` | 62,934 |
| `/tools/grafana/opengraph-image` | 200 | `image/png` | 40,681 |
| `/tools/terraform/opengraph-image` | 200 | `image/png` | 39,195 |
| `/categories/software-development-databases/opengraph-image` | 200 | `image/png` | 49,462 |
| `/findings/opengraph-image` | 200 | `image/png` | 46,973 |
| `/stack/opengraph-image` | 200 | `image/png` | 50,686 |

## Viewport Overflow Audit
| Viewport | Inner W | Scroll W | Overflow px | Notes |
|---|---:|---:|---:|---|
| `desktop-1440` | 1440 | 1425 | 0 | Initial tool `Grafana`, 56 `genrank.com` direct links |
| `mobile-390-home` | 390 | 390 | 0 | Fixed bottom tabbar active, horizontal chip rail |
| `mobile-390-findings` | 390 | 390 | 0 | Clean table scroll without page overflow |
| `mobile-390-grafana` | 390 | 390 | 0 | 3-lane `ko/en/ja` divergence bar + actions |
| `mobile-320-home` | 320 | 320 | 0 | Ultra-narrow safe layout |

## Interactive E2E Results
- Safe-Swap simulator toggle (`Before → After` warning reduction): `true`
- Empty search result state (`빈 결과:` + filter reset + live lookup bridge): `true`
- Live external ledger verifier (`nginx` live query to `endoflife.date` + `OSV.dev`): `true`
- Saved stack basket persistence across `/stack` & live nav badge: `true` (`0px` overflow)
