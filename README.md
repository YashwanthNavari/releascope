<div align="center">

  <img src="assets/releascope-hero-banner.svg" alt="Releascope — See the evidence. Ship with confidence." width="100%" />

  <br />
  <br />

  [![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![React](https://img.shields.io/badge/React-18.3-61DAFB?style=for-the-badge&logo=react&logoColor=172033)](https://react.dev/)
  [![Node.js](https://img.shields.io/badge/Node.js-24%20LTS-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
  [![Better-SQLite3](https://img.shields.io/badge/SQLite-WAL%20Mode-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
  [![AWS Amplify](https://img.shields.io/badge/AWS-Amplify%20Frontend-FF9900?style=for-the-badge&logo=awsamplify&logoColor=white)](https://main.d2t0fkmgdd1yme.amplifyapp.com)
  [![AWS EC2 + S3](https://img.shields.io/badge/AWS-EC2%20%2B%20S3%20Vault-232F3E?style=for-the-badge&logo=amazonaws&logoColor=white)](https://13.206.198.78.sslip.io/api/health)
  [![Ollama](https://img.shields.io/badge/Ollama-Qwen2.5--Coder%3A3B-172033?style=for-the-badge)](https://ollama.ai/)
  [![Vitest](https://img.shields.io/badge/Vitest-528%2F528%20Passed-0F9F8A?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)

  <br />

  <h3>Releascope — See the evidence. Ship with confidence.</h3>

  <p align="center">
    <b>Releascope</b> (built on the DeployPulse engineering core) is a Software Delivery Intelligence and Release Assurance platform that correlates real-time GitHub Actions CI/CD failures, grounds code modifications using directional diff polarity, executes optional local inference via Ollama (Qwen2.5-Coder:3B), archives SHA-256 canonical evidence bundles to Amazon S3, and enforces deterministic policy gates so engineers ship with verified confidence.
  </p>

  <p align="center">
    <a href="#production-deployment-endpoints">Live Endpoints</a> &middot;
    <a href="#executive-overview--the-problem">The Dilemma</a> &middot;
    <a href="#tripartite-trust-formula">Trust Formula</a> &middot;
    <a href="#aws-production-architecture">AWS Architecture</a> &middot;
    <a href="#core-platform-capabilities">Capabilities</a> &middot;
    <a href="#quickstart--local-development">Quickstart</a> &middot;
    <a href="#verification-matrix--test-results">Verification</a>
  </p>

</div>

---

## Production Deployment Endpoints

Releascope runs in a split production topology on AWS (`ap-south-1`, Mumbai): the React 18 SPA is hosted on AWS Amplify, while the Express API, SQLite WAL volume, GitHub poller, and Caddy TLS reverse proxy run in Docker Compose on EC2.

| Service | Endpoint | Notes |
| --- | --- | --- |
| **Releascope Frontend** | [https://main.d2t0fkmgdd1yme.amplifyapp.com](https://main.d2t0fkmgdd1yme.amplifyapp.com) | AWS Amplify (`main` branch, Vite production bundle) |
| **Backend API** | [https://13.206.198.78.sslip.io](https://13.206.198.78.sslip.io) | EC2 `c7i-flex.large` + Caddy automatic HTTPS to `127.0.0.1:3001` |
| **Backend Health Check** | [https://13.206.198.78.sslip.io/api/health](https://13.206.198.78.sslip.io/api/health) | Public JSON health check verifying Express and SQLite readiness |

---

## Executive Overview & The Problem

Modern continuous integration produces high volumes of raw log telemetry, yet root-cause clarity and release-readiness accountability remain fragmented across logs, commits, and ad-hoc AI wrappers.

| Dimension | Unbounded Cloud PR Bots | Releascope Release Assurance |
| --- | --- | --- |
| **Inference Privacy** | Proprietary source diffs sent to external cloud LLM APIs | Optional 100% local LLM inference via Ollama (`127.0.0.1:11434`); zero cloud LLM egress |
| **Diff Polarity** | Frequently confuses removed lines (`-`) with introduced lines (`+`) | Directional Diff Grounder explicitly separates baseline removals from additions |
| **Release Authority** | Autonomous bots approve or merge unverified patches | Deterministic Policy Gate overrides AI to `CHANGES_REQUESTED` whenever CI fails |
| **Branch Coverage** | Single-branch pollers miss feature/release branch regressions | 500-branch discovery with HTTP `304` ETag caching and Deletion Guard |
| **Audit Trail** | Ephemeral chat comments with no integrity verification | SQLite WAL persistence plus SHA-256 canonical bundles archived to `AES256` S3 |

Releascope operates on a strict engineering invariant: **AI assists, evidence validates, and human engineers decide.**

---

## Tripartite Trust Formula

<div align="center">
  <img src="assets/releascope-pipeline-banner.svg" alt="Tripartite Trust Formula: AI Proposes, Deterministic Validates, Engineer Decides" width="100%" />
</div>

### Safety Invariants

1. **Advisory Invariant:** Local AI inference is strictly non-autonomous. It generates diagnostic explanations and advisory unified diffs, with zero credentials or permissions to push commits or merge pull requests.
2. **Deterministic Precedence:** When GitHub Actions reports a failure or the 47-rule deterministic engine detects a regression, the Policy Gate locks the release decision to `CHANGES_REQUESTED` or `BLOCKED`.
3. **6-Check Patch Validation:** Every suggested patch is validated against unified diff hunk syntax, target file alignment, directional operator polarity, non-empty hunks, actionable code content, and bounded hunk size.

---

## AWS Production Architecture

<div align="center">
  <img src="assets/releascope-architecture-banner.svg" alt="Releascope AWS Production Architecture in ap-south-1" width="100%" />
</div>

<br />

```mermaid
flowchart LR
    User[Engineer Browser] --> Amplify[AWS Amplify SPA]
    Amplify -->|HTTPS + CORS| Caddy[Caddy Reverse Proxy 443]
    Caddy -->|127.0.0.1:3001| Express[Express Backend Container]
    Express --> Auth[Rate Limiter & Admin Key Guard]
    Auth --> Engine[47-Rule Analyzer & Redactor]
    Auth --> Monitor[30s GitHub Poller & ETag Cache]
    Engine --> SQLite[(SQLite WAL EBS Volume)]
    Engine -->|AES256 + SHA-256| S3[(Private AWS S3 Bucket)]
    Express -->|awslogs driver| CW[CloudWatch /releascope/app]
    Monitor -->|Fine-Grained PAT| GitHub[GitHub REST API]
```

---

## Core Platform Capabilities

### 1. Runtime GitHub Integration & Verification
- **8-State Verification Machine:** Explicitly classifies connectivity into `NOT_CONFIGURED`, `CONNECTED`, `AUTHENTICATION_FAILED`, `INSUFFICIENT_PERMISSIONS`, `RATE_LIMITED`, `NETWORK_ERROR`, `API_UNAVAILABLE`, and `ACCOUNT_MISMATCH`.
- **Header-Verified Permissions:** Reads real `x-oauth-scopes` headers (and transparently reports `scopesHeaderAvailable: false` for fine-grained PATs) without fabricating scope claims.
- **Credential Isolation:** `GITHUB_TOKEN` is loaded deterministically on the backend, never returned to the browser, and redacted from error responses and logs via `sanitizeGitHubMessage()`.

### 2. GitHub Actions Workflow Diagnostics & 47-Rule Engine
- Retrieves workflows (`GET /api/repos/:owner/:repo/workflows`), workflow runs, jobs, and raw runner logs (with `10 MB` streaming cap and safe redirect-domain validation).
- Redacts tokens, Bearer headers, AWS keys, and private keys before persistence or analysis.
- Classifies failures deterministically across 47 rules covering unit/integration test assertions, TypeScript/compiler errors, linters, Docker builds, dependency errors, timeouts, permissions, and resource limits.

### 3. Multi-Branch Monitoring Engine
- **Bounded Discovery:** Discovers up to **500 branches** per repository (`per_page=100`, 5-page cap) with conditional `ETag` (`304 Not Modified`) polling.
- **Deletion Guard:** Prevents transient network or pagination errors from marking active branches deleted; preserves soft-deleted branch history (`is_deleted = 1`).
- **Per-Branch AI Policies:** Supports `DEFAULT_BRANCH_ONLY`, `ALL_NEW`, and `MANUAL_ONLY` with atomic transaction rollback (`BRANCH_DISABLED`) if monitoring is paused mid-flight.

### 4. Settings & Runtime Administration Center
- Consolidated operational console covering **System Overview**, **GitHub Integration**, **Continuous Monitoring** (SQLite-persisted cadence), **AI Configuration**, **Diagnostic Engine** (read-only 47-rule registry), **Evidence Storage**, **Security & Privacy** boundaries, **Notifications** (honest `NOT_IMPLEMENTED` state), **Data Management** (JSON export), and **Diagnostics & Logs** (bounded redacted event stream).

### 5. Code Studio & Releascope Journal
- **Code Studio:** In-browser workspace inspection, path-traversal protection, TypeScript AST/JSON/YAML validation, and human-reviewed patch workflows.
- **Releascope Journal (`/journal`):** Editorial publication hub featuring LinkedIn embed integration (`frame-src` CSP-scoped to `www.linkedin.com`), category filters, and engineering topic cards.

---

## Historical & Simulated Validation Scenarios

### Winter Hacks 2026 — Simulated Winter-Relief Dispatch Scenario
- Exposed via `POST /api/demo/winter-relief` for `build-bros/winter-relief-dispatch` (explicitly labeled `simulated: true`).
- Models a threshold regression (`temperature <= 0` changed to `temperature < 0`) that misses a freezing alert at `0°C`.
- Processes the simulated CI log through the real normalizer, redactor, and 47-rule analyzer (`TEST_FAILURE`), returning `releaseGate.decision: "BLOCKED"`.

### Historical Controlled Defect Validation (CRC32 PR #1)
- Validated against an intentional arithmetic fault in `YashwanthNavari/testingfile` (`src/checksum.ts:21`, bitwise XOR `^` replaced with `+`).
- The 47-rule engine isolated `TEST_FAILURE`, the Directional Diff Grounder flagged the `+` introduction against `-` `^`, local `qwen2.5-coder:3b` proposed restoring `^` (6/6 validator score), and the Policy Gate enforced `CHANGES_REQUESTED`.

---

## Monorepo Structure

```text
releascope/
├── amplify.yml                        # AWS Amplify monorepo build specification
├── assets/                            # Animated SVG banners and brand emblems
├── docker-compose.yml                 # Production backend Compose stack (127.0.0.1:3001 + awslogs)
├── Dockerfile                         # Multi-stage Node 24 LTS production image
├── docs/                              # Architecture, deployment, and phase audit reports
├── packages/
│   ├── shared/                        # Shared TypeScript contracts and DTOs
│   ├── backend/                       # Express API, SQLite WAL, GitHub poller, 47-rule analyzer, S3 vault
│   └── frontend/                      # React 18.3 + Vite SPA, Settings Center, Code Studio, Journal
├── scripts/                           # DB isolation and verification utilities
├── blueprint.txt                      # Immutable architectural specification (52,298 bytes)
└── package.json                       # npm workspaces configuration
```

---

## Quickstart & Local Development

### Prerequisites
- **Node.js:** `24.x` LTS (or `20+` LTS)
- **Ollama (optional):** Installed at `http://127.0.0.1:11434` with `ollama pull qwen2.5-coder:3b` (set `OLLAMA_ENABLED=false` to run without local AI)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/YashwanthNavari/releascope.git
cd releascope
npm ci
```

### 2. Configure Environment
Copy `.env.example` to `.env` in the repository root (never commit `.env`):
```env
NODE_ENV=development
PORT=3001
GITHUB_TOKEN=your_fine_grained_github_pat
GITHUB_USERNAME=YashwanthNavari
GITHUB_TARGET_REPO=YashwanthNavari/releascope
DATABASE_PATH=./data/deploypulse.sqlite
OLLAMA_ENABLED=false
AI_ANALYSIS_ENABLED=false
```

### 3. Build & Test
```bash
npm run typecheck
npm run build
npm test
```

### 4. Run Locally
```bash
# Terminal 1 — Backend API (http://localhost:3001)
npm run dev:backend

# Terminal 2 — Frontend Vite Dev Server (http://localhost:5173)
npm run dev:frontend
```

---

## Security & Operational Boundaries

- **Network & Transport:** EC2 port `3001` is bound strictly to `127.0.0.1` behind Caddy TLS (`13.206.198.78.sslip.io`); SSH port `22` is closed (remote management via AWS Systems Manager).
- **CORS & Rate Limiting:** Production `CORS_ORIGIN` is locked to `https://main.d2t0fkmgdd1yme.amplifyapp.com`; Express applies sliding-window rate limits (`120 req/min` public, `20 req/min` mutations).
- **Administrative Protection:** When `ADMIN_API_KEY` is configured, `/api/settings/*`, `/api/aws/*`, `/api/github/*`, `/api/code-studio/*`, and mutation endpoints require `X-Releascope-Admin-Key` or `Authorization: Bearer`.
- **AWS Credentials & S3:** EC2 uses an IAM Instance Profile (`ReleascopeEC2Profile`) with no static AWS keys in `.env`. The S3 Evidence Vault enforces Block Public Access, `AES256` SSE-S3, and versioning; S3 Object Lock (WORM) and retrieval-side hash re-verification are not implemented.
- **Deployment Scope:** Targets single-team or controlled deployments; multi-user authentication and OS-level container sandboxing for Code Studio are not implemented.

---

## Technical Specifications & Verification Matrix

| Parameter | Specification |
| --- | --- |
| **Runtime** | Node.js 24 LTS, Express 4, TypeScript 5.7, React 18.3, Vite 6 |
| **Database** | `better-sqlite3` in WAL mode (`deploypulse-data` Docker volume) |
| **Deterministic Engine** | 47 active rules, 10 failure categories, 6-check patch validator |
| **AI Model (Optional)** | `qwen2.5-coder:3b` via local Ollama (`temperature: 0.1`, queue cap `50`) |
| **Cloud Infrastructure** | AWS Amplify (`d2t0fkmgdd1yme`), EC2 `c7i-flex.large` (`ap-south-1`), S3 (`AES256`), CloudWatch (`/releascope/app`) |

```text
========================================================================================
RELEASCOPE MONOREPO TEST SUITE — 528 / 528 PASSING
========================================================================================
Workspace                                   Test Files      Passed Tests    Status
----------------------------------------------------------------------------------------
@deploypulse/backend (Express & SQLite)     45 files        431 tests       PASS
@deploypulse/frontend (React 18.3 & Router) 17 files         97 tests       PASS
----------------------------------------------------------------------------------------
TOTAL MONOREPO COVERAGE                     62 files        528 tests       PASS
========================================================================================
```

---

## Team & License

Built by **Build Bros (`CBFR26`)** for **Winter Hacks 2026** (`Rishvin Reddy`, `Navari Yashwanth Reddy`, `Pocharam Gayathri`, `Guggilla Yogamruth Reddy`).

Distributed under the **MIT License**. See [LICENSE](LICENSE) for details.
