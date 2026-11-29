# Security Incident Response Plan (IRP) — DocVault

This document formalizes the preparation, detection, triage, containment, eradication, recovery, and post-mortem procedures applicable to the **DocVault** platform (`devsecops-k3s-platform`), relying exclusively on existing controls and tools.

---

## 1. Preparation

### Scope and Technical Inventory
- **Kubernetes environments (`k3s`):** `devsecops-staging` (validation/DAST) and `devsecops-prod` (production).
- **Application components:** `gateway` (Nginx), `frontend` (React/Nginx), `auth-service` (FastAPI), `app-service` (FastAPI), `file-service` (Go/Gin), `auth-db` (PostgreSQL), `app-db` (PostgreSQL), `minio` (S3 object storage).
- **Preventive controls in place:**
  - Blocking CI/CD pipeline (`.gitlab-ci.yml`): Gitleaks, Semgrep, Bandit, Trivy, Checkov, Cosign, OWASP ZAP.
  - Kubernetes admission control (`kyverno/`): `verify-image-signature`, `require-non-root-user`, `block-vulnerable-images` in `Enforce` mode.
  - Network isolation (`helm/network-policies/`): 9 active `NetworkPolicy` resources in `devsecops-prod`.
- **Pre-established procedures:**
  - Administrator access management and revocation: [docs/runbooks/promote-admin.md](promote-admin.md).
  - RBAC limitations reference: [docs/design/rbac.md](../design/rbac.md).

---

## 2. Detection

Security events are detected through three complementary sources:

1. **Prometheus Monitoring (`monitoring/prometheus/alert-rules.yaml`):**
   - `HighAuthFailureRate` (`warning`): more than `0.5 req/s` HTTP `401` responses on `/auth/token` for 2 minutes (suspected brute-force attack).
   - `PodCrashLooping` (`critical`): repeated container restarts in `devsecops-prod`.
   - `ServiceDown` (`critical`): service unavailability in `devsecops-prod`.
2. **Falco Runtime Detection (`falco/custom-rules.yaml`):**
   - `Shell Spawned in Container` (`CRITICAL`).
   - `Read Sensitive File in Container` (`WARNING`).
   - `Unexpected Outbound Network Connection` (`WARNING` in `devsecops-prod`).
   - `Write to /tmp in Container` (`WARNING` in `devsecops-prod`).
3. **CI/CD Pipeline and External SOC Environment:**
   - Blocking pipeline failures (Gitleaks secret leak, Trivy `HIGH`/`CRITICAL` CVE, blocking ZAP alert) or Kyverno admission rejections (`kubectl get events`).
   - Correlation and escalation demonstration in the external SOC environment (Wazuh → TheHive / n8n / email notifications), outside the DocVault cluster deployment.

---

## 3. Triage and Qualification

When an alert is raised, the operator assesses criticality before taking corrective action:

1. **Identify source and scope:**
   - Inspect Kubernetes events and Pod status:
     ```bash
     kubectl get pods -n devsecops-prod
     kubectl get events -n devsecops-prod --sort-by=.lastTimestamp | tail -n 30
     ```
   - Inspect structured JSON logs from services or the Gateway (without exposing tokens; `/download/[REDACTED]` is masked by Nginx).
2. **Distinguish false positives from real incidents:**
   - Documented example: [INC-002](../incidents/INC-002.md) (Gitleaks false positives on dummy test tokens and persistent CI runner state).
   - Verify whether a Falco alert stems from nominal behavior (e.g., `pg_isready` probes) or unexpected access.
3. **Classify severity:**
   - **Critical (`P1`):** active secret leak (e.g., `JWT_SECRET_KEY`), `admin` account compromise, unauthorized shell execution in a Pod.
   - **High (`P2`):** exploitable `CRITICAL`/`HIGH` CVE in production, sustained brute-force attack, authorization anomaly.
   - **Medium / Low (`P3`):** tooling false positive, non-exploitable anomaly in staging.

---

## 4. Containment

Immediate actions based on incident type (prioritizing evidence preservation):

- **Compromised user or administrator account:**
  - Immediately disable the account via `PATCH /auth/admin/users/{id}/status` (or via SQL as a last resort in [promote-admin.md](promote-admin.md#4-compromised-account)).
  - *Known limitation:* `app-service` and `file-service` validate JWTs statelessly; an already issued token remains valid for up to 15 minutes. To invalidate all sessions immediately, rotate `jwt-secret` and restart deployments.
- **Secret leak in Git or CI (case [INC-001](../incidents/INC-001.md)):**
  - Switch the repository to private if exposed.
  - Immediately rotate the affected Kubernetes Secret (`jwt-secret`, database credentials, or MinIO keys) and protected GitLab CI variables.
  - Restart dependent deployments to load the new secret.
- **Suspicious Pod behavior (`Shell Spawned`, anomalous outbound connection):**
  - Capture Pod logs (`kubectl logs`) and Falco events before restarting.
  - Isolate or delete the compromised Pod (the `Deployment` recreates a compliant Pod verified by Kyverno).

---

## 5. Eradication and Recovery

1. **Eradication:**
   - Fix the application vulnerability, update the image/dependency (e.g., Go `1.26.10` → `1.26.11` for `CVE-2026-97054`), or purge Git history if a secret was committed.
   - Verify history using `gitleaks detect --source . --config .gitleaks.toml --redact`.
2. **Recovery:**
   - Rebuild and sign updated images through the GitLab CI/CD pipeline (rootless BuildKit → Trivy → Cosign → staging deployment by SHA-256 digest → ZAP DAST → manual production promotion).
   - Verify return to nominal state:
     ```bash
     kubectl rollout status deployment/<service> -n devsecops-prod
     curl -i http://<NODE_IP>:30080/health
     ```

---

## 6. Post-Mortem

Every confirmed incident or significant false positive is documented in [docs/incidents/](../incidents/) detailing:
- Detection timeline and technical analysis;
- Containment and revocation measures applied with supporting evidence;
- Lessons learned and preventive controls added (e.g., `GIT_STRATEGY: clone`, targeted `.gitleaksignore`, validation rules).

**Existing references:** [INC-001.md](../incidents/INC-001.md) · [INC-002.md](../incidents/INC-002.md)
