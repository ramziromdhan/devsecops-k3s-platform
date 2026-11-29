# RBAC Design (DocVault)

Status: implemented on `main`.

## 1. Design Decisions

| # | Decision | Rationale |
|---|---|---|
| 1 | Two roles, `user` and `admin`. `auth-db` is the source of truth | `auth-service` admin routes read the role from the database: account deactivation is immediate there |
| 2 | Registration: `user` role enforced server-side. Any submitted `role` field is ignored, counted, and logged | Clients never choose their own role |
| 3 | Token claims: `sub`, `exp`, `role`. `app-service` does not query `auth-service` | Avoids synchronous inter-service coupling |
| 4 | Missing, unknown, or non-string role: `user`. Only the exact string `admin` grants privileges | Fail-closed design |
| 5 | Manual SQL promotion only, without an `ADMIN_EMAIL` variable | Email is not verified at signup: the first user registering with that address would otherwise become admin |
| 6 | Disabled account: rejected at login and by `get_current_user`, with the same error message as an invalid password | Account status is not disclosed |
| 7 | Status PATCH: self-modification forbidden, `FOR UPDATE` lock on active administrators | Two administrators cannot deactivate each other concurrently |
| 8 | Token lifetime: 15 minutes | Limits the exposure window of limitations 1 and 2 |
| 9 | Idempotent startup migration (`ADD COLUMN IF NOT EXISTS`, `CHECK` constraint, advisory lock) | `create_all()` does not alter an existing table |

## 2. Routes

| Route | Service | Required Role | Role Source | Rejection |
|---|---|---|---|---|
| POST /auth/register | auth | none | enforced `user` | 400 |
| POST /auth/token | auth | none | database | 401 (credentials or disabled account) |
| GET /auth/me | auth | authenticated | database | 401 |
| GET /auth/admin/users | auth | admin | database | 401, 403 |
| PATCH /auth/admin/users/{id}/status | auth | admin | database | 400 (self), 403, 404, 409, 422 |
| GET /admin/items | app | admin | token | 401, 403 |
| /items | app | authenticated | unused | 401, 404 (other user's item) |

## 3. Audit Logs and Metrics

JSON events: `register_role_ignored`, `authz_denied`, `login_failed` (reason), `admin_status_refused`, `admin_status_changed`, `admin_items_listed`. No email, password, or token is logged.
Metrics: `auth_authz_denied_total{reason}`, `auth_login_failed_total{reason}`, `auth_register_role_attempt_total`, `app_authz_denied_total{reason}`.

## 4. Threats Covered

| Threat (STRIDE) | Control | Evidence |
|---|---|---|
| Elevation of Privilege: role chosen at signup | Role enforced, field ignored | smoke: "role=admin ignored" |
| Spoofing: forged, expired, or `alg: none` token | Pinned algorithm, `exp` and `sub` required | unit tests |
| Elevation of Privilege: forged `admin` token signed with secret | `auth-service` routes: role re-read from database | smoke: "forged token rejected" |
| Repudiation | Audit log of administrative actions | events listed above |
| Information Disclosure: account status | Identical login error message | smoke |

OWASP mapping: A01 Broken Access Control, A07 Identification and Authentication Failures, A09 Security Logging and Monitoring Failures.

## 5. Known Limitations

1. An already issued JWT remains valid until expiration (15 minutes), even after account deactivation, because `app-service` only validates the token.
2. Same for role demotion: `/admin/items` accepts the role embedded in the token until expiration.
3. The HS256 secret is shared across services: any service holding it can technically sign an `admin` token accepted by `app-service`. Alternative: RS256, where only `auth-service` holds the private key.
4. Startup migration runs under the application database user; in production, a dedicated migration account would be preferable.
5. Email addresses are not verified at registration.
6. Audit logs are not tamper-protected against modification by someone with log access.
7. The "last administrator" branch (409) is not reachable through the API because self-modification is forbidden; it acts as a safeguard.

## 6. Tests

`tests/rbac/test_roles.py` (unit test, no database, run by CI) and `tests/rbac/auth-smoke.sh` (ephemeral PostgreSQL: legacy table migration, concurrent race between two admins, forged token).
