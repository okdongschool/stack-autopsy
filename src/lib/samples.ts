/** Example inputs for the one-click presets. Every image tag below exists on its registry. */
import type { ManifestFile } from "./manifest-parse";

export const LIVE_SAMPLE_REPO = "okdongschool/stack-autopsy";

export const RISKY_STACK_FILES: ManifestFile[] = [
  {
    path: "docker-compose.yml",
    content: `services:
  grafana:
    image: grafana/grafana:13.0
    ports:
      - "3000:3000"
  terraform:
    image: hashicorp/terraform:1.15
    working_dir: /infra
    volumes:
      - ./infra:/infra
  mongo:
    image: mongo:8.0
    ports:
      - "27017:27017"
    volumes:
      - db-data:/data/db
  cache:
    image: redis:8.8-alpine
    ports:
      - "6379:6379"

volumes:
  db-data:
`,
  },
  {
    path: "package.json",
    content: `{
  "name": "sample-api",
  "private": true,
  "dependencies": {
    "fastify": "^5.1.0",
    "ioredis": "^5.4.2",
    "mongoose": "^8.9.0"
  }
}
`,
  },
];

export const DOCKER_SAMPLE_COMPOSE = `services:
  web:
    image: node:20-alpine
    command: npm start
    depends_on:
      - db
      - cache
  proxy:
    image: nginx:1.27-alpine
    ports:
      - "80:80"
  db:
    image: postgres:14-alpine
    environment:
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD}
    volumes:
      - pg-data:/var/lib/postgresql/data
  cache:
    image: redis:8.8-alpine
  metrics:
    image: prom/prometheus:v3.12.0
  dashboard:
    image: grafana/grafana:13.0

volumes:
  pg-data:
`;

export const PACKAGE_SAMPLE = RISKY_STACK_FILES[1].content;

export const AI_ANSWER_SAMPLE =
  "백엔드 DB는 MongoDB와 Redis, 배포는 Terraform과 Kubernetes, 모니터링은 Grafana를 권장합니다.";
