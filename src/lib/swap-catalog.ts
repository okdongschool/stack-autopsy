/**
 * src/lib/swap-catalog.ts
 * Replacement candidates that do the same job, with the work each one actually takes.
 * Licenses and image tags were checked against the linked originals on SWAP_VERIFIED_DATE.
 * Target versions are not written here: they come from data/eol-cycles.json, refreshed weekly.
 */

export const SWAP_VERIFIED_DATE = "2026-12-24";

export type SwapKind = "drop_in" | "migration" | "upgrade";

export const SWAP_KIND_LABEL: Record<SwapKind, string> = {
  drop_in: "호환 교체",
  migration: "코드 이전 필요",
  upgrade: "버전만 올림",
};

export interface SwapOption {
  kind: Exclude<SwapKind, "upgrade">;
  name: string;
  /** Set when the replacement is itself one of the GenRank-tracked tools */
  targetSlug: string | null;
  license: string;
  licenseUrl: string;
  eolProduct: string | null;
  /** Builds the image reference from the target cycle; null when no image line can be rewritten */
  image: ((cycle: string) => string) | null;
  /** Tag suffixes that also exist on the replacement image */
  keepSuffix: string[];
  /** Whether a Dockerfile FROM line may be rewritten too */
  dockerfile: boolean;
  npm: { from: string[]; name: string; range: string } | null;
  /** What the person still has to do by hand */
  effort: string;
}

const POSTGRES_TARGET = {
  kind: "migration" as const,
  name: "PostgreSQL",
  targetSlug: "postgresql",
  license: "PostgreSQL License",
  licenseUrl: "https://www.postgresql.org/about/licence/",
  eolProduct: "postgresql",
  image: (cycle: string) => `postgres:${cycle}`,
  keepSuffix: [],
  dockerfile: false,
};

export const SWAP_CATALOG: Record<string, SwapOption> = {
  redis: {
    kind: "drop_in",
    name: "Valkey",
    targetSlug: null,
    license: "BSD-3-Clause",
    licenseUrl: "https://github.com/valkey-io/valkey/blob/unstable/COPYING",
    eolProduct: "valkey",
    image: (cycle) => `valkey/valkey:${cycle}`,
    keepSuffix: ["alpine"],
    dockerfile: true,
    npm: null,
    effort:
      "클라이언트 코드는 그대로 씁니다. 다만 Redis 7.4 이상이 만든 RDB·AOF 파일은 읽지 못하므로, 캐시가 아니라 저장소로 쓰고 있다면 데이터를 따로 옮겨야 합니다.",
  },
  terraform: {
    kind: "drop_in",
    name: "OpenTofu",
    targetSlug: null,
    license: "MPL-2.0",
    licenseUrl: "https://github.com/opentofu/opentofu/blob/main/LICENSE",
    eolProduct: "opentofu",
    image: (cycle) => `ghcr.io/opentofu/opentofu:${cycle}`,
    keepSuffix: [],
    // OpenTofu 1.10+ images refuse to be used as a build base.
    dockerfile: false,
    npm: null,
    effort:
      "명령어가 terraform에서 tofu로 바뀝니다. Terraform 1.6 이후에 추가된 문법을 쓰고 있다면 tofu plan 결과를 먼저 비교하세요.",
  },
  mongodb: {
    ...POSTGRES_TARGET,
    npm: { from: ["mongoose", "mongodb"], name: "pg", range: "^8.23.1" },
    effort:
      "쿼리와 모델 코드를 다시 써야 합니다. 패치는 의존성과 컨테이너 설정만 바꾸므로, 새 프로젝트이거나 도입 전일 때 적용하세요.",
  },
  mysql: {
    ...POSTGRES_TARGET,
    npm: { from: ["mysql2", "mysql"], name: "pg", range: "^8.23.1" },
    effort:
      "SQL 방언과 드라이버가 달라 쿼리 확인이 필요합니다. MySQL을 수정해 배포하지 않는 팀이라면 GPL-2.0 확인만으로 충분할 수 있습니다.",
  },
  sentry: {
    kind: "drop_in",
    name: "GlitchTip",
    targetSlug: null,
    license: "MIT",
    licenseUrl: "https://gitlab.com/glitchtip/glitchtip-backend/-/blob/master/LICENSE",
    eolProduct: null,
    image: null,
    keepSuffix: [],
    dockerfile: false,
    npm: null,
    effort:
      "Sentry SDK 코드는 그대로 두고 DSN 주소만 바꿉니다. FSL 제약은 Sentry 서버를 직접 운영할 때의 문제라, sentry.io를 구독 중이라면 바꿀 필요가 없습니다.",
  },
  cursor: {
    kind: "migration",
    name: "VS Code",
    targetSlug: "vscode",
    license: "MIT (소스 코드)",
    licenseUrl: "https://github.com/microsoft/vscode/blob/main/LICENSE.txt",
    eolProduct: null,
    image: null,
    keepSuffix: [],
    dockerfile: false,
    npm: null,
    effort: "개인 편집기라 저장소 파일은 바뀌지 않습니다. 설정과 확장은 대부분 그대로 가져올 수 있습니다.",
  },
};

/** Tags we can bump in place when the pinned version is about to lose support. */
export const UPGRADE_TAGS: Record<string, (cycle: string, latest: string | null) => string> = {
  grafana: (cycle) => cycle,
  // Prometheus only publishes full `vX.Y.Z` tags.
  prometheus: (cycle, latest) => `v${latest ?? cycle}`,
  postgresql: (cycle) => cycle,
  mysql: (cycle) => cycle,
};

export const UPGRADE_EFFORT: Record<string, string> = {
  grafana: "이미지 태그만 바꿉니다. AGPL-3.0은 그대로 남으니, 수정 없이 사내에서만 쓰는지 확인하세요.",
  prometheus: "이미지 태그만 바꿉니다. 올리기 전에 데이터 디렉터리를 백업하세요.",
  postgresql: "메이저 버전이 바뀌면 데이터 디렉터리가 호환되지 않습니다. pg_dump 또는 pg_upgrade로 옮기세요.",
  mysql: "메이저 버전이 바뀌면 mysqldump 백업 후 업그레이드 점검을 먼저 실행하세요.",
};

/** Last cycle released before the license changed. Pinning at or below it keeps the old terms. */
export const LICENSE_CHANGED_AFTER: Record<string, { cycle: string; license: string }> = {
  redis: { cycle: "7.2", license: "BSD-3-Clause" },
  terraform: { cycle: "1.5", license: "MPL-2.0" },
  grafana: { cycle: "7", license: "Apache-2.0" },
};
