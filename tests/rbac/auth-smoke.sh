#!/usr/bin/env bash
# Intégration RBAC d'auth-service avec une base PostgreSQL jetable (Docker). Ne touche pas au cluster.
set -u
cd "$(dirname "$0")/../.."
NET=rbac-smoke-$$; PG=rbac-pg-$$; AU=rbac-auth-$$; PORT="${PORT:-18001}"; B="http://127.0.0.1:$PORT"
PGPW=$(openssl rand -hex 12); JWTK=$(openssl rand -hex 32); PW="$(openssl rand -hex 10)Aa1"; fail=0
cleanup() { docker rm -f "$AU" "$PG" >/dev/null 2>&1; docker network rm "$NET" >/dev/null 2>&1; }
trap cleanup EXIT
check()   { if [ "$2" = "$3" ]; then echo "OK    $1"; else echo "ÉCHEC $1 (attendu $2, obtenu $3)"; fail=1; fi; }
sql()     { docker exec "$PG" psql -h 127.0.0.1 -U postgres -d authdb -tAc "$1" 2>&1; }
code()    { curl -s -o /dev/null -w '%{http_code}' "$@"; }
reg()     { code -X POST "$B/auth/register" -H 'Content-Type: application/json' -d "$1"; }
tok()     { curl -s -X POST "$B/auth/token" -d "username=$1&password=$PW" | jq -r .access_token; }
role_of() { python3 -c "import sys,base64,json;p=sys.argv[1].split('.')[1];print(json.loads(base64.urlsafe_b64decode(p+'='*(-len(p)%4))).get('role'))" "$1" 2>/dev/null; }
b64url()  { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
forge()   { local h p s; h=$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)
            p=$(printf '{"sub":"%s","role":"admin","exp":%s}' "$1" "$(( $(date +%s) + 300 ))" | b64url)
            s=$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$JWTK" -binary | b64url); echo "$h.$p.$s"; }
wait_ready() { for _ in $(seq 1 40); do curl -sf "$B/health" >/dev/null && return 0; sleep 2; done
               echo "ARRÊT : service non prêt"; docker logs "$AU" 2>&1 | tail -5; exit 1; }
patch()   { curl -s -o /dev/null -w '%{http_code}' -X PATCH -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$3" "$B/auth/admin/users/$2/status"; }

docker network create "$NET" >/dev/null
docker run -d --name "$PG" --network "$NET" -e POSTGRES_PASSWORD="$PGPW" -e POSTGRES_DB=authdb postgres:15-alpine >/dev/null
until docker exec "$PG" psql -h 127.0.0.1 -U postgres -d authdb -c 'select 1' >/dev/null 2>&1; do sleep 1; done
docker build -q -t auth-rbac services/auth-service >/dev/null || { echo "ARRÊT : build impossible"; exit 1; }

# Ancienne table, sans colonne role, avec un compte existant (le cas du cluster)
HASH=$(docker run --rm --entrypoint python auth-rbac -c "from passlib.context import CryptContext;print(CryptContext(schemes=['bcrypt']).hash('$PW'))")
docker exec -i "$PG" psql -h 127.0.0.1 -U postgres -d authdb -v h="$HASH" >/dev/null <<'SQL'
CREATE TABLE users (id SERIAL PRIMARY KEY, email VARCHAR UNIQUE, hashed_password VARCHAR,
                    is_active BOOLEAN DEFAULT true, created_at TIMESTAMP DEFAULT now());
INSERT INTO users (email, hashed_password) VALUES ('legacy@example.com', :'h');
SQL
docker run -d --name "$AU" --network "$NET" -p "127.0.0.1:$PORT:8001" \
  -e DATABASE_URL="postgresql://postgres:$PGPW@$PG:5432/authdb" -e JWT_SECRET_KEY="$JWTK" auth-rbac >/dev/null
wait_ready

echo "== Migration d'une ancienne table"
check "colonne role ajoutée, compte existant = user" user "$(sql "SELECT role FROM users WHERE email='legacy@example.com'")"
check "contrainte CHECK créée" 1 "$(sql "SELECT count(*) FROM pg_constraint WHERE conname='users_role_check'")"
check "connexion d'un compte existant (rôle dans le jeton)" user "$(role_of "$(tok legacy@example.com)")"
docker restart "$AU" >/dev/null; wait_ready
check "migration idempotente (redémarrage)" 200 "$(code "$B/health")"

echo "== Contrôle positif"
check "inscription avec role=admin acceptée" 201 "$(reg "{\"email\":\"adm@example.com\",\"password\":\"$PW\",\"role\":\"admin\"}")"
T0=$(tok adm@example.com)
check "role=admin ignoré à l'inscription" user "$(role_of "$T0")"
sql "UPDATE users SET role='admin' WHERE email='adm@example.com'" >/dev/null
check "administrateur promu par SQL : accès (la base fait foi)" 200 "$(code -H "Authorization: Bearer $T0" "$B/auth/admin/users")"
[ "$fail" = 0 ] || { echo "ARRÊT : le contrôle positif a échoué"; exit 1; }
TA=$(tok adm@example.com); check "nouveau jeton : rôle admin" admin "$(role_of "$TA")"

echo "== Contrôles négatifs"
check "sans jeton refusé" 401 "$(code "$B/auth/admin/users")"
check "jeton invalide refusé" 401 "$(code -H "Authorization: Bearer $(openssl rand -hex 40)" "$B/auth/admin/users")"
check "utilisateur ordinaire refusé" 403 "$(code -H "Authorization: Bearer $(tok legacy@example.com)" "$B/auth/admin/users")"
check "jeton admin forgé avec le vrai secret : refusé (rôle lu en base)" 403 "$(code -H "Authorization: Bearer $(forge legacy@example.com)" "$B/auth/admin/users")"
IDA=$(sql "SELECT id FROM users WHERE email='adm@example.com'")
check "auto-désactivation refusée" 400 "$(patch "$TA" "$IDA" '{"is_active":false}')"
reg "{\"email\":\"tgt@example.com\",\"password\":\"$PW\"}" >/dev/null; IDT=$(sql "SELECT id FROM users WHERE email='tgt@example.com'"); TT=$(tok tgt@example.com)
check "champ inconnu dans le corps refusé" 422 "$(patch "$TA" "$IDT" '{"is_active":false,"role":"admin"}')"
check "utilisateur inexistant" 404 "$(patch "$TA" 999999 '{"is_active":false}')"
check "désactivation d'un autre compte" 200 "$(patch "$TA" "$IDT" '{"is_active":false}')"
check "connexion du compte désactivé refusée" 401 "$(code -X POST "$B/auth/token" -d "username=tgt@example.com&password=$PW")"
check "ancien jeton du compte désactivé refusé" 401 "$(code -H "Authorization: Bearer $TT" "$B/auth/me")"
check "rôle invalide refusé par la base" 1 "$(sql "UPDATE users SET role='root' WHERE email='tgt@example.com'" | grep -c 'violates check constraint')"

echo "== Course entre deux administrateurs"
for e in r1 r2; do reg "{\"email\":\"$e@example.com\",\"password\":\"$PW\"}" >/dev/null; sql "UPDATE users SET role='admin' WHERE email='$e@example.com'" >/dev/null; done
T1=$(tok r1@example.com); T2=$(tok r2@example.com)
ID1=$(sql "SELECT id FROM users WHERE email='r1@example.com'"); ID2=$(sql "SELECT id FROM users WHERE email='r2@example.com'")
f1=$(mktemp); f2=$(mktemp)
{ patch "$T1" "$ID2" '{"is_active":false}'; printf '\n'; } >"$f1" &
{ patch "$T2" "$ID1" '{"is_active":false}'; printf '\n'; } >"$f2" &
wait
check "exactement une désactivation réussit" 1 "$(cat "$f1" "$f2" | grep -c '^200$')"
check "un seul des deux administrateurs reste actif" 1 "$(sql "SELECT count(*) FROM users WHERE email IN ('r1@example.com','r2@example.com') AND is_active")"
rm -f "$f1" "$f2"

[ "$fail" = 0 ] && echo "RÉSULTAT : tous les contrôles passent"
exit "$fail"
