# Runbook: Managing Administrators

Rules: never include a password, hash, or token in a ticket, message, or commit. Log every operation (who, when, why).

## 0. Helper Function

`psql` commands run inside the `auth-db` Pod, where the image environment variables are already defined.

    dbx() { kubectl -n devsecops-prod exec -i deploy/auth-db -- sh -c \
      'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -v email="$1"' _ "$1"; }

Check variable names (without printing values):

    kubectl -n devsecops-prod exec deploy/auth-db -- env | cut -d= -f1 | grep '^POSTGRES_'

## 1. Promote

    EMAIL=user@example.com
    dbx "$EMAIL" <<'SQL'
    UPDATE users SET role='admin' WHERE email = :'email' AND is_active RETURNING id, email, role;
    SQL

No rows returned: account does not exist or is disabled. The new administrator must log in again to obtain a token with the updated role.

## 2. Verify

    dbx x <<'SQL'
    SELECT id, email, role, is_active FROM users WHERE role='admin' ORDER BY id;
    SQL

## 3. Demote (Safeguard: another active administrator remains)

    dbx "$EMAIL" <<'SQL'
    UPDATE users SET role='user'
    WHERE email = :'email' AND role='admin'
      AND (SELECT count(*) FROM users WHERE role='admin' AND is_active AND email <> :'email') >= 1
    RETURNING id, email, role;
    SQL

No rows: either not an administrator, or the last active one.

## 4. Compromised Account

Prefer the API (`PATCH /auth/admin/users/{id}/status`); otherwise:

    dbx "$EMAIL" <<'SQL'
    UPDATE users SET is_active=false WHERE email = :'email' RETURNING id, email, is_active;
    SQL

Effect: login and `auth-service` routes are rejected immediately. Existing tokens remain accepted by `app-service` for up to 15 minutes. To revoke faster, rotate `jwt-secret` and restart services (see INC-001): all active sessions are then invalidated.

## 5. No Active Administrators Remaining

Promote another active account (section 1). Document the incident.
