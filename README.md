<div align="center">

# DocVault — DevSecOps Secure Document Sharing Platform

**A secure microservices-based document-sharing platform deployed on Kubernetes (k3s), powered by a 9-stage GitLab CI/CD DevSecOps pipeline with blocking security gates, Cosign image signing, and Kyverno admission control.**

[![Kubernetes](https://img.shields.io/badge/Kubernetes-k3s-326CE5?style=flat-square&logo=kubernetes&logoColor=white)](#06-kubernetes-architecture)
[![Helm](https://img.shields.io/badge/Helm-3.17.3-0F1689?style=flat-square&logo=helm&logoColor=white)](#06-kubernetes-architecture)
[![GitLab CI](https://img.shields.io/badge/GitLab%20CI%2FCD-9%20Stages-FC6D26?style=flat-square&logo=gitlab&logoColor=white)](#08-devsecops-cicd-pipeline)
[![Supply Chain](https://img.shields.io/badge/Supply%20Chain-BuildKit%20%7C%20Cosign%20%7C%20Kyverno-2EA44F?style=flat-square)](#09-software-supply-chain-security)
[![Security Gates](https://img.shields.io/badge/Security-Gitleaks%20%7C%20Semgrep%20%7C%20Trivy%20%7C%20ZAP-B31B1B?style=flat-square)](#08-devsecops-cicd-pipeline)

</div>

---

## Table of Contents

- [01. Project Overview](#01-project-overview)
- [02. Key Features](#02-key-features)
- [03. Technology Stack](#03-technology-stack)
- [04. System Architecture](#04-system-architecture)
- [05. Application Architecture](#05-application-architecture)
- [06. Kubernetes Architecture](#06-kubernetes-architecture)
- [07. Application Security](#07-application-security)
- [08. DevSecOps CI/CD Pipeline](#08-devsecops-cicd-pipeline)
- [09. Software Supply Chain Security](#09-software-supply-chain-security)
- [10. Security Monitoring](#10-security-monitoring)
- [11. Security Audit and Remediation](#11-security-audit-and-remediation)
- [12. Application Screenshots](#12-application-screenshots)
- [13. Project Structure](#13-project-structure)
- [14. Installation and Configuration](#14-installation-and-configuration)
- [15. Deployment](#15-deployment)
- [16. Testing and Validation](#16-testing-and-validation)
- [17. Troubleshooting](#17-troubleshooting)
- [18. Project Outcomes and Future Improvements](#18-project-outcomes-and-future-improvements)
- [19. Conclusion](#19-conclusion)

---

## 01. Project Overview

### About DocVault

**DocVault** (`devsecops-k3s-platform`) is a microservices-based platform for secure document transfer and sharing. It was designed to implement a comprehensive **DevSecOps** approach, covering the entire application lifecycle, from development to runtime security enforcement on a **Kubernetes k3s** cluster.

### Problems Addressed

Sharing sensitive documents exposes web platforms to several categories of security risks:

1. **Broken Access Control:** privilege escalation during registration, missing ownership checks, or improperly validated JWTs.
2. **Document Leakage and Tampering:** uncontrolled data transfers, missing recipient restrictions, or the inability to verify document integrity on the client side.
3. **Exposed Secrets and Vulnerable Dependencies:** credentials accidentally committed to Git or deployment of libraries containing critical vulnerabilities.
4. **Unverified Software Supply Chain:** execution of unsigned Docker images, mutable image tags such as `latest`, or containers running with root privileges.

### Functional and Security Objectives

- **Functional objectives:** provide a modern React interface supporting authentication, file uploads through MinIO pre-signed URLs, time- and quota-limited sharing links, SHA-256 integrity verification, account administration, and real activity-log consultation.
- **Security objectives:** implement a **Defense in Depth** strategy combining strict API validation, a hardened Nginx Gateway, L3/L4 network isolation through `NetworkPolicy`, non-root execution using minimal images (`scratch` / `alpine`), and cryptographic admission control.

### DevSecOps Added Value

Every code change goes through a blocking **GitLab CI/CD** pipeline implementing a Shift-Left Security approach.

The pipeline includes secret detection, SAST, IaC auditing, dependency and image scanning, rootless image builds, Cosign signing, staging deployment using SHA-256 digests, authenticated OWASP ZAP DAST testing, and manual promotion to production protected by Kyverno.

---

## 02. Key Features

### Authentication and Session Management

- Registration (`POST /auth/register`) with strict server-side assignment of the `user` role.
- OAuth2 Password login (`POST /auth/token`) issuing an `HS256` JWT valid for **15 minutes**, with profile retrieval through `GET /auth/me`.
- Manual session refresh (`POST /auth/refresh`) restricted to valid, non-expired tokens, with the user role reloaded from the database.
- Browser session persistence using `sessionStorage`, with an expiration counter aligned with the JWT `exp` claim.

### User and Role Management (RBAC)

- Two-role model (`user` and `admin`) protected by a SQL `CHECK` constraint in `auth-db` ([docs/design/rbac.md](docs/design/rbac.md)).
- Fail-closed `normalize_role()` function: only the exact string `"admin"` grants administrative privileges.
- Strict ownership-based access control (`owner_email`) on business resources (`/items`, `/share`).

### Uploads Using MinIO Pre-Signed URLs

A three-step workflow orchestrated by `file-service` ([upload.go](services/file-service/internal/handler/upload.go)):

1. `POST /files/initiate`: creates file metadata in the database with `status = 'pending'`.
2. `POST /files/:id/presign-part`, followed by a direct browser-to-MinIO `PUT` request, avoiding unnecessary load on the microservices.
3. `POST /files/:id/complete`: validates the upload and changes its status to `ready`.

### Recipient-Restricted Secure Sharing

- Generates a sharing link containing a cryptographically random 256-bit token (`crypto/rand`, 64 hexadecimal characters) through `POST /share` ([share.go](services/file-service/internal/handler/share.go)).
- Restricts access to the designated recipient (`recipient_email`), verified server-side through `isAuthorizedRecipient()` when calling `GET /download/:token`.

### Expiration and Download Quotas

Each sharing link defines:

- An expiration date (`expires_at`).
- A maximum download quota (`max_downloads`, default `5`).
- A download counter (`download_count`).
- A revocation flag (`is_revoked`).

See [001_init.sql](services/file-service/migrations/001_init.sql).

### SHA-256 Integrity Verification

- SHA-256 fingerprint calculated during upload and verified in the browser using `js-sha256` ([crypto.ts](frontend/src/utils/crypto.ts)).
- Verification result persisted in the database through `PATCH /download/:token/verify`, using `download_logs.integrity_verified`.

### Administration

- User account management through `/admin/users` (`GET /auth/admin/users`, `PATCH /auth/admin/users/{user_id}/status`).
- SQL `FOR UPDATE` locking prevents simultaneous deactivation of the last active administrator.
- Administration page exposed through the frontend route `/admin/items`.

### Activity Logs

- Administrator-only endpoint `GET /admin/activity-logs` in `file-service` ([activity.go](services/file-service/internal/handler/activity.go)).
- Real SQL aggregation of:
  - `UPLOAD` events from `files` with `ready` status.
  - `SHARE` events from `share_links`.
  - `DOWNLOAD` events from `download_logs`.
- Events are displayed in the `/admin/items` interface ([AuditItems.tsx](frontend/src/pages/admin/AuditItems.tsx)).

---

## 03. Technology Stack

Only technologies and versions explicitly verified in the repository are listed below.

### Frontend

- **React** `18.3.1` and **React Router** `^7.18.7` ([frontend/package.json](frontend/package.json)).
- **TypeScript** `~5.6.2` and **Vite** `^6.0.1`.
- **Tailwind CSS** `^3.4.16` and **Lucide React** `^0.468.0`.
- **js-sha256** `^1.1.0` for browser-side SHA-256 fingerprint calculation.
- **Nginx** `alpine` ([frontend/Dockerfile](frontend/Dockerfile)) — non-root static file server in production.

### Backend

- **Python** `3.12-slim`, **FastAPI** `0.162.2`, **Pydantic** `2.14.3`, **SQLAlchemy** `2.0.57`, **PyJWT** `2.15.1`, and **Uvicorn** `0.54.0` (`auth-service` and `app-service`, [requirements.txt](services/auth-service/requirements.txt)).
- **Go** `1.26.11`, **Gin** `v1.12.0`, **golang-jwt/jwt/v5** `v5.3.1`, and **minio-go/v7** `v7.2.1` (`file-service`, [go.mod](services/file-service/go.mod)).

### Database and Object Storage

- **PostgreSQL** `15-alpine` (Docker Compose) / `15.18` ([helm/auth-db/Chart.yaml](helm/auth-db/Chart.yaml), [helm/app-db/Chart.yaml](helm/app-db/Chart.yaml)).
- **MinIO** `RELEASE.2024-12-18T13-15-44Z` ([helm/minio/values.yaml](helm/minio/values.yaml)) — S3-compatible object storage.

### API Gateway

- **Nginx** `alpine` ([gateway/nginx.conf](gateway/nginx.conf), [helm/gateway/values.yaml](helm/gateway/values.yaml)) — L7 routing, rate limiting, security headers, and JSON logging.

### Kubernetes

- **k3s** — target Kubernetes cluster.
- **Helm** `3.17.3` ([.gitlab-ci.yml](.gitlab-ci.yml)) — 10 independent charts in [helm/](helm/).
- **Kyverno** `kyverno.io/v1` ([kyverno/](kyverno/)) — admission control in `Enforce` mode.

### CI/CD

- **GitLab CI/CD** ([.gitlab-ci.yml](.gitlab-ci.yml)) — 9-stage pipeline.
- **BuildKit** `v0.34.1-rootless` — builds container images without a privileged Docker daemon.

### Security Tooling

- **Gitleaks** `v8.30.1` — secret detection.
- **Semgrep** `1.183.0` — SAST (`p/security-audit`, `p/owasp-top-ten`).
- **Bandit** `1.9.4` — Python SAST.
- **Trivy** `0.76.1` — dependency and container image vulnerability scanning.
- **Checkov** `3.4.5` — Helm IaC security auditing.
- **Cosign** (`alpine:edge`) — image signing and cryptographic verification.
- **OWASP ZAP** (`ghcr.io/zaproxy/zaproxy:stable`) — full DAST and OpenAPI scanning.

### Monitoring

- **Prometheus** (`ServiceMonitor` and `PrometheusRule`, [monitoring/prometheus/](monitoring/prometheus/)).
- **prometheus-fastapi-instrumentator** `8.1.0` and **prometheus/client_golang** `v1.24.1`.
- **Falco** ([falco/custom-rules.yaml](falco/custom-rules.yaml)) — runtime security detection rules.
- **DefectDojo** ([monitoring/defectdojo/](monitoring/defectdojo/)) — scripts for importing reports into an external instance.

---

## 04. System Architecture

The platform uses a **single network entry point** (Nginx Gateway), which serves the frontend SPA and routes API requests to the three microservices while isolating databases and internal storage.

Large file transfers are performed directly between the browser and MinIO through pre-signed URLs.

```mermaid
flowchart TD
    Browser["Browser / HTTP Client"] -->|HTTP NodePort 30080 Prod / 30081 Staging| GW["Nginx API Gateway (:8080)"]
    Browser -->|"PUT / GET Pre-signed URL (Staging :30900)"| MINIO

    subgraph K8S["Kubernetes k3s Cluster (devsecops-prod / devsecops-staging)"]
        GW -->|"SPA Routes & /assets/*"| FE["React Frontend / Nginx (:8080)"]
        GW -->|"/auth/*"| AUTH["auth-service FastAPI (:8001)"]
        GW -->|"/items, /admin/*"| APP["app-service FastAPI (:8002)"]
        GW -->|"/files/*, /share, /download/*, /admin/activity-logs"| FILE["file-service Go/Gin (:8003)"]

        AUTH -->|TCP :5432| AUTHDB[("auth-db PostgreSQL")]
        APP -->|TCP :5432| APPDB[("app-db PostgreSQL")]
        FILE -->|TCP :5432| APPDB
        FILE -->|S3 API :9000| MINIO[("MinIO Object Storage :9000")]
    end
```

---

## 05. Application Architecture

### Frontend ([frontend/](frontend/))

- **Purpose:** React/TypeScript SPA providing the dashboard, upload workflow, sharing, downloads with SHA-256 verification, user profile, user administration, and Activity Logs.
- **Communication:** relative HTTP requests (`VITE_API_BASE_URL || ''`) to the same origin through the Nginx Gateway, avoiding complex CORS exposure or client-side secrets.
- **Execution:** static files served by Nginx (`UID 101`) with a read-only filesystem (`readOnlyRootFilesystem: true`).

### Nginx API Gateway ([gateway/nginx.conf](gateway/nginx.conf) and [helm/gateway/](helm/gateway/))

- **Purpose:** single L7 reverse proxy, rate limiting, HTTP security header injection, and structured JSON logging.
- **Smart routing:** distinguishes browser navigation (`Accept: text/html` without `Authorization`) from API/XHR requests on shared paths such as `/upload` and `/admin/items`.

### Auth Service ([services/auth-service/](services/auth-service/))

- **Purpose:** account management, OAuth2 Password authentication, JWT issuance and refresh (`HS256`, 15 minutes), and user status administration.
- **Endpoints:** `POST /auth/register`, `POST /auth/token`, `GET /auth/me`, `POST /auth/refresh`, `GET /auth/admin/users`, `PATCH /auth/admin/users/{user_id}/status`, `GET /health`, `GET /metrics`.
- **Dependency:** `auth-db` (PostgreSQL).

### App Service ([services/app-service/](services/app-service/))

- **Purpose:** business item management (`items`) with strict ownership isolation.
- **Endpoints:** `GET /items`, `POST /items`, `DELETE /items/{item_id}`, `GET /admin/items`, `GET /health`, `GET /metrics`.
- **Dependency:** `app-db` (PostgreSQL); independently validates JWTs using `JWT_SECRET_KEY`.

### File Service ([services/file-service/](services/file-service/))

- **Purpose:** multipart and pre-signed MinIO upload orchestration, sharing link generation and validation, SHA-256 integrity tracking, and administrator activity logging.
- **Endpoints:** `POST /files/initiate`, `POST /files/:id/presign-part`, `POST /files/:id/complete`, `POST /share`, `GET /download/:token`, `PATCH /download/:token/verify`, `GET/POST /upload`, `GET /admin/activity-logs`, `GET /health`, `GET /metrics`.
- **Dependencies:** `app-db` (tables `files`, `share_links`, `download_logs`) and `minio:9000`.

### Persistence and Storage ([helm/auth-db/](helm/auth-db/), [helm/app-db/](helm/app-db/), [helm/minio/](helm/minio/))

- `auth-db`: PostgreSQL (`authdb`, PVC `1Gi`).
- `app-db`: PostgreSQL (`appdb`, PVC `1Gi`, shared by `app-service` and `file-service`).
- `minio`: internal S3 storage (`uploads`, PVC `5Gi`), exposed in staging through `NodePort 30900` ([values-staging.yaml](helm/minio/values-staging.yaml)) to allow direct browser `PUT` requests.

---

## 06. Kubernetes Architecture

The **k3s** cluster isolates environments using two separate namespaces (`devsecops-staging` and `devsecops-prod`) and deploys each component through **10 Helm charts** located in [helm/](helm/).

```mermaid
flowchart TB
    KYV["Kyverno ClusterPolicies (Enforce: Signature, Non-Root, CVE)"] -.->|Admission Control| NS

    subgraph NS["Namespace devsecops-prod / devsecops-staging"]
        SVC_GW["Service gateway (NodePort 30080/30081)"] --> POD_GW["Gateway Pod (:8080)"]

        subgraph APP_TIER["Application Services & Workloads (ClusterIP)"]
            SVC_FE["frontend (:8080)"] --> POD_FE["Frontend Pod (UID 101)"]
            SVC_AUTH["auth-service (:8001)"] --> POD_AUTH["auth-service Pod (UID 1001)"]
            SVC_APP["app-service (:8002)"] --> POD_APP["app-service Pod (UID 1001)"]
            SVC_FILE["file-service (:8003)"] --> POD_FILE["file-service Pod (UID 1001)"]
        end

        subgraph DATA_TIER["Data & Persistent Storage"]
            SVC_ADB["auth-db (:5432)"] --> POD_ADB["auth-db Pod + PVC 1Gi"]
            SVC_APPDB["app-db (:5432)"] --> POD_APPDB["app-db Pod + PVC 1Gi"]
            SVC_MINIO["minio (:9000)"] --> POD_MINIO["minio Pod + PVC 5Gi"]
        end

        POD_GW --> SVC_FE
        POD_GW --> SVC_AUTH
        POD_GW --> SVC_APP
        POD_GW --> SVC_FILE

        POD_AUTH --> SVC_ADB
        POD_APP --> SVC_APPDB
        POD_FILE --> SVC_APPDB
        POD_FILE --> SVC_MINIO
    end
```

### Governance and Network Isolation

- **Namespaces:** `devsecops-staging` (CI validation and DAST) and `devsecops-prod` (manual promotion). Prometheus manifests target the `monitoring` namespace.
- **Helm charts:** `auth-db`, `app-db`, `minio`, `auth-service`, `app-service`, `file-service`, `frontend`, `gateway`, `network-policies`, and `rbac`.
- **NetworkPolicies ([helm/network-policies/](helm/network-policies/)):** 9 policies (defined across 8 template files) restricting L3/L4 traffic:
  - `netpol-frontend`: ingress only from `gateway:8080`, with `egress: []` (no outbound traffic).
  - `netpol-gateway`: external ingress and egress restricted to application service ports and DNS (`kube-system:53`).
  - `netpol-auth-service`, `netpol-app-service`, `netpol-file-service`, `netpol-auth-db`, `netpol-app-db`, `netpol-minio`, and `netpol-allow-prometheus-scrape`: traffic restricted to legitimate peers.
- **ServiceAccounts and RBAC ([helm/rbac/](helm/rbac/)):** dedicated accounts `auth-service-sa`, `app-service-sa`, `file-service-sa`, and `gateway-sa`, configured with `automountServiceAccountToken: false` and no additional `Role`/`RoleBinding` resources ([rbac-validation.md](docs/security/rbac-validation.md)).
  *Note: the `gateway`, `auth-db`, and `app-db` deployments still use the `default` ServiceAccount.*
- **Kyverno admission control ([kyverno/](kyverno/)):** three `ClusterPolicy` resources in `Enforce` mode validate Cosign signatures, non-root execution, and the absence of Trivy `CRITICAL` vulnerability annotations.

---

## 07. Application Security

| Security Control | Verified Implementation |
|---|---|
| **JWT and Expiration** | Fixed `HS256` algorithm, `JWT_SECRET_KEY` of at least 32 characters required at startup, mandatory `exp` and `sub` claims (`jwt.WithExpirationRequired()` in Go), and a 15-minute token lifetime. |
| **Fail-Closed RBAC** | `normalize_role()` grants `admin` only on an exact `"admin"` match; roles are reloaded from PostgreSQL on sensitive `auth-service` routes; `RequireAdmin()` middleware in `file-service`. |
| **Ownership Validation** | Queries filtered by `owner_email` extracted from the authenticated JWT `sub` claim (`/items`, `/share`), preventing IDOR vulnerabilities. |
| **Recipient Restriction** | `isAuthorizedRecipient()` compares the database `recipient_email` with the authenticated user's email before allowing `GET /download/:token`. |
| **Pre-Signed URLs** | File transfers are performed directly between the browser and MinIO using temporary URLs generated server-side. |
| **SHA-256 Integrity** | Fingerprint recorded during upload, recalculated in the browser (`js-sha256`), and validated through `PATCH /download/:token/verify`. |
| **Log Protection** | Application logs use JSON without passwords or tokens; Nginx masks `/download/<token>` through `map $request_uri $loggable_uri` → `"/download/[REDACTED]"`. |
| **HTTP Headers and CSP** | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Cache-Control: no-store`, `server_tokens off`, and a strict Content Security Policy for the React SPA. |
| **Rate Limiting** | Nginx `limit_req_zone`: `5r/m` on `/auth/token` and `30r/m` on production APIs ([values.yaml](helm/gateway/values.yaml)); thresholds increased in staging only for ZAP scans ([staging.yaml](helm/environments/staging.yaml)). |

---

## 08. DevSecOps CI/CD Pipeline

The [.gitlab-ci.yml](.gitlab-ci.yml) file defines **9 sequential stages** and **15 jobs**, executed on a clean repository clone (`GIT_STRATEGY: clone`).

```mermaid
flowchart TD
    S1["1. test<br/>startup-and-jwt | generate-openapi"] --> S2["2. security<br/>gitleaks | semgrep | bandit | trivy-deps | checkov-helm"]
    S2 --> S3["3. build<br/>buildkit-images (4 rootless images)"]
    S3 --> S4["4. scan-images<br/>scan-images (Trivy HIGH/CRITICAL)"]
    S4 --> S5["5. sign<br/>sign-images (Cosign by digest)"]
    S5 --> S6["6. verify<br/>verify-images (cosign verify)"]
    S6 --> S7["7. deploy<br/>deploy-staging (Helm k3s)"]
    S7 --> S8["8. security-dast<br/>dast-staging | zap-api-staging"]
    S8 --> S9["9. promote<br/>deploy-production (Manual)"]
```

### Stages and Jobs

- **`test`**
  - `startup-and-jwt`: executes `test_jwt.py`, `test_roles.py`, and `test_ownership.py` (`tests/jwt/test_refresh.py` is available locally and not yet wired into this CI job).
  - `generate-openapi`: generates `openapi.json` using [make-openapi.py](tests/security/make-openapi.py) for OpenAPI DAST scanning.
- **`security`**
  - `gitleaks` (`v8.30.1`): scans the full Git history using [.gitleaks.toml](.gitleaks.toml) and blocks on any finding (`--exit-code 1`), with 4 documented test-fixture exceptions in [.gitleaksignore](.gitleaksignore).
  - `semgrep` (`1.183.0`): performs SAST (`p/security-audit`, `p/owasp-top-ten`) on `services/` and `frontend/src/`, blocking on `ERROR`-severity findings (`--severity ERROR --error`).
  - `bandit` (`1.9.4`): performs Python static analysis on `services/` (generates JSON report then fails on findings).
  - `trivy-deps` (`0.76.1`): scans `services/` and `frontend/`, blocking fixable `HIGH` and `CRITICAL` vulnerabilities (`--ignore-unfixed --exit-code 1`).
  - `checkov-helm` (`3.4.5`): audits `helm/` (`--framework helm`) using 16 documented `skip-check` rules in [.checkov.yaml](.checkov.yaml).
- **`build`**
  - `buildkit-images` (`moby/buildkit:v0.34.1-rootless`): builds and pushes `auth-service`, `app-service`, `file-service`, and `frontend` images to the GitLab Container Registry.
- **`scan-images`**
  - `scan-images` (`Trivy 0.76.1`): scans the four pushed images by SHA-256 digest and blocks fixable `HIGH` and `CRITICAL` vulnerabilities (`--ignore-unfixed --exit-code 1`).
- **`sign` and `verify`**
  - `sign-images`: signs all four image digests using `COSIGN_PRIVATE_KEY` (`--tlog-upload=false`).
  - `verify-images`: cryptographically verifies all four signatures using `cosign.pub` (`allow_failure: false`).
- **`deploy` and `security-dast`**
  - `deploy-staging` (`Helm 3.17.3`): deploys signed image digests to `devsecops-staging`.
  - `dast-staging` (`zap-full-scan.py` with [zap-auth-hook.py](tests/security/zap-auth-hook.py)) and `zap-api-staging` (`zap-api-scan.py` against `openapi.json`): tolerate ZAP `WARN` codes via `-I` and enforce blocking through [check-zap-report.py](tests/security/check-zap-report.py) on `CRITICAL` alerts or `HIGH` alerts with `High`/`Confirmed` confidence.
- **`promote`**
  - `deploy-production`: manual deployment (`when: manual`), restricted to the protected default branch, deploying all four verified digests to `devsecops-prod`.

---

## 09. Software Supply Chain Security

The software supply chain protects artifact integrity from the Git commit to runtime execution on k3s:

1. **Rootless builds:** BuildKit (`v0.34.1-rootless`) builds images without a privileged Docker daemon.
2. **Minimal non-root images:**
   - `auth-service` and `app-service`: final `FROM scratch` stage running as `USER 1001`, without `pip`, `setuptools`, or `wheel`.
   - `file-service`: static Go binary (`CGO_ENABLED=0`) on `FROM scratch`, running as `USER 1001:1001`.
   - `frontend`: multi-stage `node:20-alpine` → `nginx:alpine`, configured for `UID 101` and a read-only filesystem.
3. **Immutable digest identification:** Helm charts receive only `image.digest=sha256:...`, never mutable tags during CI deployment.
4. **Blocking vulnerability scanning:** Trivy blocks fixable `HIGH` or `CRITICAL` vulnerabilities before signing.
5. **Cosign signing and verification:** every image digest is signed and verified in CI before deployment using `cosign.pub`.
6. **Kyverno admission enforcement (`Enforce`):**
   - [verify-image-signature.yaml](kyverno/verify-image-signature.yaml): requires a valid Cosign signature (`verifyDigest: true`) in `devsecops-prod` and `devsecops-staging`.
   - [require-non-root.yaml](kyverno/require-non-root.yaml): enforces `runAsNonRoot: true` and `allowPrivilegeEscalation: false`.
   - [block-vulnerable-images.yaml](kyverno/block-vulnerable-images.yaml): rejects production Pods annotated with `trivy.aquasec.com/critical-count > 0`.

---

## 10. Security Monitoring

Security monitoring covers application performance, Kubernetes infrastructure health, and runtime threat detection.

The architecture distinguishes between components configured in this repository and an **external SOC environment running on a separate machine**.

### 10.1 Monitoring Configurations in This Repository

The following configurations target the k3s environment:

#### Prometheus ([monitoring/prometheus/](monitoring/prometheus/))

- [servicemonitor-microservices.yaml](monitoring/prometheus/servicemonitor-microservices.yaml): collects `/metrics` every `15s` in `devsecops-prod` from services carrying the `monitored: "true"` label.
- [alert-rules.yaml](monitoring/prometheus/alert-rules.yaml): defines:
  - `HighAuthFailureRate`: more than `0.5 req/s` HTTP `401` responses on `/auth/token` for 2 minutes.
  - `PodCrashLooping`.
  - `ServiceDown`.

#### Falco ([falco/custom-rules.yaml](falco/custom-rules.yaml))

Four custom rules are versioned for the `falco-rules` ConfigMap. The Falco Helm deployment itself is external to this repository.

- `Shell Spawned in Container` (`CRITICAL`).
- `Read Sensitive File in Container` (`WARNING`).
- `Unexpected Outbound Network Connection` (`WARNING` in `devsecops-prod`).
- `Write to /tmp in Container` (`WARNING` in `devsecops-prod`).

### 10.2 Grafana Observability Dashboard

The Grafana dashboard provides a centralized view of Kubernetes infrastructure health, system resources, runtime security events, and DocVault HTTP performance.

It uses Prometheus as its data source and contains four panels:

1. **Kubernetes Workload Health:** Kubernetes Pod status (Running, Pending, and Failed).
2. **Infrastructure Resources:** CPU and RAM utilization of the Kubernetes node.
3. **Falco Runtime Security:** events detected by Falco rules, providing visibility into observed container activity.
4. **DocVault HTTP Traffic & Latency:** HTTP request throughput and average latency for the `auth-service` and `app-service` microservices.

![Grafana — DocVault DevSecOps Observability Dashboard](docs/screenshots/grafana-docvault-observability.png)

*Figure — DocVault DevSecOps monitoring overview using Grafana and Prometheus.*

### 10.3 External SOC Integration — Runtime Security and Incident Response

In addition to the DevSecOps monitoring stack, this project demonstrates how runtime security events generated by Falco can be handled by an **independent Security Operations Center (SOC)**.

**The SOC runs on a separate machine and is not part of the DocVault Kubernetes deployment.** This separation reflects two complementary environments:

- **DocVault / k3s environment:** hosts the application, Kubernetes workloads, Prometheus, Grafana, and Falco.
- **External SOC environment:** provides centralized security monitoring, incident management, workflow automation, and notifications.

The SOC environment uses the following components:

| Component | Role |
|---|---|
| **Falco** | Detects suspicious runtime activity in Kubernetes containers. |
| **Wazuh** | Centralizes and analyzes security alerts received from the monitored environment. |
| **TheHive** | Supports incident creation, investigation, and tracking. |
| **n8n** | Orchestrates security workflows and automates selected response steps. |
| **Gmail** | Delivers email notifications for security alerts. |

#### Logical Integration Flow

The following diagram illustrates the demonstrated security monitoring and incident response workflow. It represents the logical relationship between the two environments, not a single deployment.

```mermaid
flowchart LR
    subgraph K8S["Environment 1 — DocVault / k3s"]
        PODS["Kubernetes Workloads"]
        FALCO["Falco Runtime Detection"]
        PODS --> FALCO
    end

    subgraph SOC["Environment 2 — External SOC (Separate Machine)"]
        WAZUH["Wazuh SIEM"]
        THEHIVE["TheHive Incident Management"]
        N8N["n8n SOAR Workflow"]
        EMAIL["Gmail Notifications"]

        WAZUH --> THEHIVE
        WAZUH --> N8N
        N8N --> EMAIL
    end

    FALCO -->|"Security Alert Forwarding"| WAZUH
```

*Note: the diagram represents the demonstrated integration path. The actual communication mechanisms and workflow triggers depend on the deployed configuration.*

#### Falco Alerts in Wazuh

Falco runtime alerts can be forwarded to the external Wazuh environment for centralized security monitoring and analysis.

![Falco Alerts in Wazuh](docs/screenshots/falco-wazuh-alerts.png)

*Figure — Falco-related security alerts displayed in the Wazuh monitoring interface.*

#### Incident Management with TheHive

TheHive provides an incident management interface for investigating and tracking security events handled by the SOC.

![Falco Security Case in TheHive](docs/screenshots/case-thehive-falco.png)

*Figure — A security case associated with a Falco alert in TheHive.*

#### SOAR Workflow Automation with n8n

n8n provides workflow orchestration for automating selected security operations and connecting the SOC components.

![n8n Security Workflow](docs/screenshots/workflow-n8n.png)

*Figure — n8n workflow used in the security alert handling process.*

#### Email Alert Notifications

Email notifications provide an additional notification channel for security events handled by the SOC workflow.

![Falco Email Alert in Gmail](docs/screenshots/falco-email-alert-gmail.png)

*Figure — Security alert notification received through Gmail.*

### 10.4 External Components and Integration Boundaries

The following components are external to this repository:

- **DefectDojo** ([monitoring/defectdojo/](monitoring/defectdojo/)): shell scripts (`import-reports.sh`, `export-trivy-operator.sh`, `daily-sync.sh`) intended to push reports to an external DefectDojo instance (`~/defectdojo`). They require local `.dd-config` configuration and path alignment, and are not wired into the automated CI/CD pipeline.
- **Trivy Operator (`trivy-system`):** deployed on the cluster and generating `VulnerabilityReport` resources (currently covering `frontend` and `gateway` in `devsecops-prod`).
- **Wazuh, TheHive, and n8n:** operate in a separate SOC environment. Their deployment manifests, Wazuh decoders, and n8n workflow definitions are not maintained in this repository.

The SOC integration is therefore documented as an external security monitoring and incident response capability, rather than as part of the DocVault application deployment.

---

## 11. Security Audit and Remediation

Security audits and incidents follow an **Before → Remediation → After-Fix Evidence** approach, documented in [docs/evidence/](docs/evidence/) and [docs/incidents/](docs/incidents/).

### VULN-01 — JWT `exp` Claim Validation in `file-service`

- **Before:** the Go JWT middleware did not require the presence of the `exp` claim ([code-before.txt](docs/evidence/zap-audit/before/VULN-01-jwt/code-before.txt)).
- **Fix:** added `jwt.WithExpirationRequired()` to the JWT validator ([code-after.txt](docs/evidence/zap-audit/after/VULN-01-jwt/code-after.txt)).
- **Evidence:** [test-results.txt](docs/evidence/zap-audit/after/VULN-01-jwt/test-results.txt).

### VULN-02 and VULN-03 — Recipient Authorization and Integrity Traceability

- **Before:** `/download/:token` did not verify the authenticated recipient's identity and did not record SHA-256 verification results ([VULN-02 before](docs/evidence/zap-audit/before/VULN-02-recipient/download-before.txt), [VULN-03 before](docs/evidence/zap-audit/before/VULN-03-integrity/download-before.txt)).
- **Fix:** implemented `isAuthorizedRecipient()` and the `PATCH /download/:token/verify` endpoint ([download.go](services/file-service/internal/handler/download.go)).
- **Evidence:** [download-test-after.txt](docs/evidence/zap-audit/after/VULN-02-recipient/download-test-after.txt) and [VULN-03 staging E2E results](docs/evidence/zap-audit/after/VULN-03-integrity/test-results.txt).

### VULN-04 (ZAP DAST) — Incomplete Content Security Policy (`CSP: Failure to Define Directive with No Fallback`)

- **Before:** the authenticated ZAP scan on `2026-11-19` flagged `CSP: Failure to Define Directive with No Fallback` (`Medium (High)`), documented in [AVANT-csp-2026-11-19.json](docs/evidence/zap/AVANT-csp-2026-11-19.json) and [AVANT-csp-2026-11-19.html](docs/evidence/zap/AVANT-csp-2026-11-19.html).
- **Fix:** completed Gateway CSP directives (`base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`) in commit `53a3dad`.
- **Evidence:** resolved in [2026-11-19-openapi-authenticated](docs/evidence/zap/after/2026-11-19-openapi-authenticated/README.md) (`0 FAIL`, CSP alert absent).

### Trivy Image — `CVE-2026-97054` (`HIGH`) in Go `1.26.10`

- **Before:** the `scan-images` job failed because of a vulnerability in `file-service` ([before/README.md](docs/evidence/trivy-image-scanning/before/README.md)).
- **Fix:** updated the build image to `golang:1.26.11-alpine`.
- **Evidence:** `0` fixable `HIGH`/`CRITICAL` vulnerabilities ([trivy-file-service-image-report.json](docs/evidence/trivy-image-scanning/after/trivy-file-service-image-report.json)).

### OWASP ZAP OpenAPI and Kyverno Admission Enforcement

- **ZAP OpenAPI (staging):** security header hardening resulted in `0 FAIL`, `2 WARN`, and `119 PASS` ([2026-11-19-openapi-authenticated](docs/evidence/zap/after/2026-11-19-openapi-authenticated/README.md)).
  *Scan scope:* [zap-auth-hook.py](tests/security/zap-auth-hook.py) authenticates a single test user (`provision-dast-user.py`), and staging rate limits are elevated (`30000r/m` / `3000r/m`) for scan stability.
- **Kyverno Enforcement:** unsigned Pods were effectively rejected (`no signatures found`), while signed Pods were successfully admitted ([production-events.txt](docs/evidence/signature-enforcement/production-events.txt), [production-pods.txt](docs/evidence/signature-enforcement/production-pods.txt)).

### Incident Response Plan and Documented Incidents

- **Incident Response Plan (IRP):** [incident-response-plan.md](docs/runbooks/incident-response-plan.md) formalizes preparation, detection, triage, containment, eradication, recovery, and post-mortem workflows using DocVault's existing tooling.
- [INC-001](docs/incidents/INC-001.md): historical exposure of a test JWT in Git (`d6536ff`) → repository made private, `jwt-secret` rotated (`2026-11-07T15:07:08Z`), Git history purged (`d6536ff` absent, `gitleaks` clean across `134` commits), and blocking Gitleaks CI controls enforced.
- [INC-002](docs/incidents/INC-002.md): Gitleaks false positives involving `curl-auth-header` and persistent runner state → switched to `GIT_STRATEGY: clone` and targeted `.gitleaksignore` entries based on fingerprints.

### Specification Compliance Summary

| Domain | Status | Primary Evidence |
|---|---|---|
| **CI/CD 9-Stage Pipeline & Gates** | Verified | [.gitlab-ci.yml](.gitlab-ci.yml) |
| **Supply Chain (BuildKit, Cosign, Kyverno)** | Verified | [kyverno/](kyverno/), [signature-enforcement](docs/evidence/signature-enforcement/) |
| **Network Isolation & Non-Root** | Verified (9 NetPols) | [helm/network-policies/](helm/network-policies/), [rbac-validation.md](docs/security/rbac-validation.md) |
| **Audit Remediations (`VULN-01`–`04`, CVE)** | Verified Before/After | [zap-audit/](docs/evidence/zap-audit/), [zap/](docs/evidence/zap/) |
| **Incident Response & Post-Mortems** | Verified | [incident-response-plan.md](docs/runbooks/incident-response-plan.md), [docs/incidents/](docs/incidents/) |
| **Runtime Detection & External SOC** | Partial (Cluster Falco active; SOC external) | [falco/custom-rules.yaml](falco/custom-rules.yaml), [docs/screenshots/](docs/screenshots/) |
| **DefectDojo & Full Trivy Operator** | Partial (Instance up; scripts unconfigured) | [monitoring/defectdojo/](monitoring/defectdojo/) |

---

## 12. Application Screenshots

### Login

![Login](docs/screenshots/login.png)

### Dashboard

![Dashboard](docs/screenshots/dashboard.png)

### Upload

![Upload](docs/screenshots/upload.png)

### Document Sharing

![Document Sharing](docs/screenshots/document-sharing.png)

### Profile

![Profile](docs/screenshots/profile.png)

### Admin Users

![Admin Users](docs/screenshots/admin-users.png)

### Activity Logs

![Activity Logs](docs/screenshots/activity-logs.png)

---

## 13. Project Structure

```text
devsecops-k3s-platform/
├── .checkov.yaml                       # Checkov Helm rules and exclusions
├── .env.example                        # Required Docker Compose variables
├── .gitleaks.toml / .gitleaksignore    # Gitleaks configuration and exceptions
├── .gitlab-ci.yml                      # DevSecOps pipeline (9 stages, 15 jobs)
├── cosign.pub                          # Cosign public key for verification
├── docker-compose.yml                  # Local orchestration (DBs, MinIO, APIs, Gateway)
├── docs/
│   ├── design/rbac.md                  # RBAC model specification and limitations
│   ├── evidence/                       # ZAP, Trivy, Kyverno, and RBAC evidence
│   ├── incidents/                      # INC-001 and INC-002 post-mortems
│   ├── runbooks/                       # promote-admin.md & incident-response-plan.md
│   ├── screenshots/                    # Application, monitoring, and SOC screenshots
│   └── security/rbac-validation.md     # kubectl auth can-i validation
├── falco/
│   └── custom-rules.yaml               # 4 custom Falco runtime detection rules
├── frontend/
│   ├── Dockerfile                      # Node 20 → Nginx Alpine non-root build
│   ├── nginx.conf                      # Static SPA configuration
│   ├── package.json                    # React 18, TypeScript, Vite, Tailwind, js-sha256
│   └── src/                             # Pages, contexts, hooks, API services
├── gateway/
│   └── nginx.conf                      # Nginx Gateway configuration (Docker Compose)
├── helm/
│   ├── app-db/ & auth-db/              # PostgreSQL 15 charts + PVC 1Gi
│   ├── app-service/ & auth-service/    # FastAPI microservice charts
│   ├── file-service/                   # Go microservice chart
│   ├── frontend/                       # Frontend SPA chart (ClusterIP :8080)
│   ├── gateway/                        # Nginx Gateway chart (NodePort 30080/30081)
│   ├── minio/                          # MinIO chart + PVC 5Gi
│   ├── network-policies/               # 9 L3/L4 NetworkPolicies (8 templates)
│   ├── rbac/                           # 4 ServiceAccounts (automountServiceAccountToken: false)
│   └── environments/staging.yaml       # Helm overrides for devsecops-staging
├── kyverno/                            # 3 Enforce ClusterPolicies (Cosign, non-root, Trivy)
├── monitoring/
│   ├── defectdojo/                     # Scripts for importing reports into external DefectDojo
│   └── prometheus/                     # ServiceMonitor and PrometheusRule
├── services/
│   ├── auth-service/                   # FastAPI: authentication, JWT, RBAC, admin users
│   ├── app-service/                    # FastAPI: /items, /admin/items
│   └── file-service/                   # Go/Gin: MinIO, sharing, SHA-256, activity logs
└── tests/
    ├── e2e/upload-flow.sh               # End-to-end upload and sharing test
    ├── jwt/                             # test_jwt.py, test_refresh.py
    ├── rbac/                            # test_roles.py, test_ownership.py, auth-smoke.sh
    └── security/                        # make-openapi.py, zap-auth-hook.py, test-ssrf.sh
```

---

## 14. Installation and Configuration

### Prerequisites

- **Local environment:** Docker Engine + Docker Compose v2, Node.js 20+, Python 3.12+, Go 1.26+.
- **Target cluster:** k3s, `kubectl`, Helm `3.17+`, and Kyverno installed on the cluster.

### 1. Clone and Configure the Repository

```bash
git clone <REPOSITORY_URL>
cd devsecops-k3s-platform
cp .env.example .env
```

Set development-only values in `.env`. Never commit this file.

```env
JWT_SECRET_KEY=<random_string_at_least_32_characters>
AUTH_DB_PASSWORD=<auth_db_password>
APP_DB_PASSWORD=<app_db_password>
MINIO_ROOT_USER=<minio_username>
MINIO_ROOT_PASSWORD=<minio_password>
```

### 2. Start the Backend Services and Gateway

```bash
docker compose up --build -d
curl -s http://127.0.0.1:8080/health
```

### 3. Develop and Build the Frontend

```bash
cd frontend
npm ci
npm run dev      # Local Vite server (proxy to http://127.0.0.1:8080)
npm run build    # TypeScript compilation + Vite bundle in frontend/dist/
```

### 4. Validate Helm Charts Locally

```bash
helm lint helm/frontend
helm lint helm/gateway
helm template gateway helm/gateway --values helm/environments/staging.yaml
```

---

## 15. Deployment

Deployment to k3s is automated through GitLab CI/CD ([.gitlab-ci.yml](.gitlab-ci.yml)), with strict environment separation.

### Staging (`devsecops-staging`)

- **Trigger:** automatic after successful cryptographic verification in `verify-images`.
- **Exposure:** Gateway on `NodePort 30081` ([staging.yaml](helm/environments/staging.yaml)); MinIO exposed through `NodePort 30900` ([values-staging.yaml](helm/minio/values-staging.yaml)).
- **Rate limiting:** increased (`30000r/m` API / `3000r/m` login) only to allow OWASP ZAP scans.

### Production (`devsecops-prod`)

- **Trigger:** manual action (`when: manual`) on the protected default branch, after successful staging DAST scans.
- **Exposure:** Gateway on `NodePort 30080` ([values.yaml](helm/gateway/values.yaml)); MinIO remains internal (`ClusterIP`).
- **Rate limiting:** strict (`30r/m` API / `5r/m` login).
- **Immutable deployment:** each chart is deployed using `helm upgrade --install ... --set-string image.digest="$DIGEST"`.

### Cluster Verification Commands

```bash
kubectl get pods,svc,networkpolicy -n devsecops-staging
kubectl get deployments,pods -n devsecops-prod
kubectl get clusterpolicy
curl -i http://<NODE_IP>:30081/health
```

---

## 16. Testing and Validation

The test suites available in the repository can be executed independently depending on the target scope.

```bash
# Python tests (JWT, refresh, RBAC, and ownership)
python3 tests/jwt/test_jwt.py
python3 tests/jwt/test_refresh.py
python3 tests/rbac/test_roles.py
python3 tests/rbac/test_ownership.py

# Database RBAC smoke test (against an active environment)
bash tests/rbac/auth-smoke.sh

# Go unit tests (file-service: JWT middleware, recipient checks, activity logs)
cd services/file-service && go test ./...

# TypeScript validation and frontend build
cd frontend && npx tsc --noEmit && npm run build

# End-to-end and SSRF tests (against an active environment)
bash tests/e2e/upload-flow.sh
bash tests/security/test-ssrf.sh
```

In CI/CD, DAST scans (`dast-staging` and `zap-api-staging`) dynamically validate the deployed staging environment before any production promotion.

---

## 17. Troubleshooting

| Symptom | Likely Cause | Diagnosis and Resolution |
|---|---|---|
| **`scan-images` / `trivy-deps` failure** | Fixable `HIGH` or `CRITICAL` vulnerability | Check the `trivy-*-report.json` artifacts; update the base image or dependency. |
| **`verify-images` failure** | Unsigned image or tag used instead of digest | Verify with `cosign verify --key cosign.pub --insecure-ignore-tlog <IMAGE>@<DIGEST>`. |
| **Kyverno admission rejection** | `PolicyViolation` (signature, `runAsNonRoot`, or Trivy annotation) | Inspect `kubectl get events -n <NS> --sort-by=.lastTimestamp`; deploy using a signed digest. |
| **Pod in `CrashLoopBackOff`** | `JWT_SECRET_KEY` shorter than 32 characters, unreachable DB, or read-only filesystem issue | Check `kubectl logs -n <NS> deploy/<APP> --previous` and `kubectl describe pod`. |
| **Gateway `502` / `504`** | Blocking `NetworkPolicy` or missing label | Check `kubectl get netpol -n <NS>` and [helm/network-policies/templates/](helm/network-policies/templates/). |
| **HTTP `401 Invalid token`** | JWT expired (> 15 minutes) or `jwt-secret` mismatch | Check that `jwt-secret` is aligned across `auth-service`, `app-service`, and `file-service`. |
| **MinIO upload failure (`PUT` / `503`)** | Incorrect `MINIO_PUBLIC_ENDPOINT` or missing CORS configuration | Check `file-service-secret` and `minio-public` (`NodePort 30900`) in staging. |
| **No metrics or alerts visible** | Missing `release: kube-prometheus-stack` label or Falco not installed | Check `kubectl get servicemonitor,prometheusrule -n monitoring`. |

---

## 18. Project Outcomes and Future Improvements

### Concrete Achievements

- **Complete DevSecOps pipeline:** 9 automated stages covering testing, secret detection, SAST, IaC auditing, image scanning, rootless builds, Cosign signing, k3s deployment, and two ZAP scans.
- **Hardened software supply chain:** minimal images (`scratch` / `alpine`), non-root execution, verified digest-based deployment, and Kyverno `Enforce` admission control.
- **Audited remediations:** documented and validated fixes for `VULN-01`, `VULN-02`, `VULN-03`, `CVE-2026-97054`, and incidents `INC-001` / `INC-002`.
- **Runtime security visibility:** custom Falco rules and a Grafana dashboard provide visibility into Kubernetes runtime events and application performance.
- **External SOC demonstration:** runtime security alerts can be handled through a separate SOC environment using Wazuh, TheHive, n8n, and email notifications.

### Known Limitations

- **Stateless JWT revocation:** `app-service` and `file-service` validate JWTs locally without querying `auth-service`; a token remains valid until its 15-minute expiration after an account is disabled ([docs/design/rbac.md](docs/design/rbac.md)).
- **Shared symmetric JWT key (`HS256`):** all services validating JWTs share `JWT_SECRET_KEY`.
- **Default ServiceAccount:** the `gateway`, `auth-db`, and `app-db` deployments still use the `default` ServiceAccount ([rbac-validation.md](docs/security/rbac-validation.md)).
- **HTTP NodePort exposure:** the Gateway listens over HTTP (`30080` / `30081`) without integrated TLS Ingress termination.
- **External monitoring dependencies:** Falco and DefectDojo rely on deployments outside this repository. Wazuh, TheHive, and n8n operate in a separate SOC environment and are not deployed as part of the DocVault k3s stack.

### Future Improvements

- Migrate JWT signing from `HS256` to `RS256` / `EdDSA`, with automated key rotation.
- Add an Ingress controller with TLS termination (`cert-manager`).
- Assign dedicated ServiceAccounts (`automountServiceAccountToken: false`) to `gateway`, `auth-db`, and `app-db`.
- Formalize and extend the integration between Falco runtime alerts and the external SIEM/SOAR environment.
- Version and document external SOC integration workflows separately from the DocVault application repository.

---

## 19. Conclusion

**DocVault** demonstrates the implementation of a polyglot microservices platform (React, FastAPI, Go, PostgreSQL, and MinIO) with security integrated throughout the software development lifecycle and runtime deployment on **Kubernetes k3s**.

By combining Shift-Left security controls in GitLab CI/CD, a signed and verified software supply chain enforced by Kyverno, strict network isolation, and reproducible audit evidence, the project provides a solid technical foundation for secure application delivery.

The external SOC integration extends this approach by demonstrating how runtime security events can be monitored and handled through a separate security operations environment. Keeping the two environments independent while documenting their integration provides a clear view of both **DevSecOps engineering** and **security monitoring and incident response** capabilities.