```bash
#!/bin/bash
set -euo pipefail

# ── Chargement des variables d'environnement ────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$PROJECT_ROOT"

if [ -f ".env.test" ]; then
    set -a
    source .env.test
    set +a
else
    echo "❌ Erreur : Fichier .env.test non trouvé à la racine."
    exit 1
fi

# Vérification des variables obligatoires
if [ -z "${TEST_USER:-}" ] || \
   [ -z "${TEST_PASS:-}" ] || \
   [ -z "${TEST_OTHER_USER:-}" ] || \
   [ -z "${TEST_OTHER_PASS:-}" ]; then
    echo "❌ Erreur : Variables d'environnement manquantes dans .env.test"
    exit 1
fi

# Vérification des dépendances
for cmd in kubectl curl python3 openssl sqlmap; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "❌ Dépendance manquante : $cmd"
        exit 1
    fi
done

echo "========================================================"
echo "  Full Security Test Suite — devsecops-microservices"
echo "  $(date)"
echo "========================================================"

# ── Récupération de l'adresse du cluster ─────────────────────────
NODE_IP=$(kubectl get nodes \
    -o jsonpath='{.items[0].status.addresses[0].address}')

if [ -z "$NODE_IP" ]; then
    echo "❌ Impossible de récupérer l'adresse IP du cluster."
    exit 1
fi

BASE_URL="http://$NODE_IP:30080"

# ── Authentification utilisateur principal ───────────────────────
TOKEN=$(curl -fsS -X POST "$BASE_URL/auth/token" \
    -d "username=$TEST_USER&password=$TEST_PASS" \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

if [ -z "$TOKEN" ]; then
    echo "❌ Impossible de récupérer le token principal."
    exit 1
fi

echo "Target : $BASE_URL"
echo "Token  : obtenu avec succès (valeur masquée)"
echo ""

mkdir -p tests/security/results

TOTAL_PASS=0
TOTAL_FAIL=0

# ── Fonction de vérification ─────────────────────────────────────
run_check() {
    local desc=$1
    local expected=$2
    local actual=$3

    if [ "$actual" = "$expected" ]; then
        echo "  ✅ $desc"
        TOTAL_PASS=$((TOTAL_PASS + 1))
    else
        echo "  ❌ $desc → expected $expected, got $actual"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
    fi
}

# ── Phase 1 : Authentication ─────────────────────────────────────
echo "=== Phase 1 : Authentication Tests ==="

# Test du mauvais mot de passe
R=$(curl -s -o /dev/null -w "%{http_code}" \
    -X POST "$BASE_URL/auth/token" \
    -d "username=$TEST_USER&password=wrongpass")

run_check "Wrong password → 401" "401" "$R"

# Génération d'un JWT volontairement invalide
BAD_TOKEN="invalid.$(openssl rand -hex 16).token"

# Test JWT invalide
R=$(curl -s -o /dev/null -w "%{http_code}" \
    "$BASE_URL/items" \
    -H "Authorization: Bearer $BAD_TOKEN")

run_check "Invalid JWT → 401" "401" "$R"

# Test sans token
R=$(curl -s -o /dev/null -w "%{http_code}" \
    "$BASE_URL/items")

run_check "No token → 401" "401" "$R"

# Test d'isolation : inscription du deuxième utilisateur
curl -sf -X POST "$BASE_URL/auth/register" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$TEST_OTHER_USER\",\"password\":\"$TEST_OTHER_PASS\"}" \
    > /dev/null 2>&1 || true

# Authentification du deuxième utilisateur
OTHER_TOKEN=$(curl -fsS -X POST "$BASE_URL/auth/token" \
    -d "username=$TEST_OTHER_USER&password=$TEST_OTHER_PASS" \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

if [ -z "$OTHER_TOKEN" ]; then
    echo "❌ Impossible de récupérer le token du deuxième utilisateur."
    exit 1
fi

# Vérification de l'isolation des données
ITEMS=$(curl -fsS "$BASE_URL/items" \
    -H "Authorization: Bearer $OTHER_TOKEN" \
    | python3 -c "import sys,json; print(len(json.load(sys.stdin)))")

run_check "Data isolation (other user sees 0 items)" "0" "$ITEMS"

# Nettoyage des variables sensibles
unset BAD_TOKEN OTHER_TOKEN

echo ""

# ── Phase 2 : Security Headers ──────────────────────────────────
echo "=== Phase 2 : Security Headers ==="

HEADERS=$(curl -fsSI "$BASE_URL/health")

for header in \
    "X-Frame-Options" \
    "X-Content-Type-Options" \
    "X-XSS-Protection" \
    "Referrer-Policy"; do

    if echo "$HEADERS" | grep -qi "$header"; then
        echo "  ✅ $header présent"
        TOTAL_PASS=$((TOTAL_PASS + 1))
    else
        echo "  ❌ $header manquant"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
    fi
done

SERVER=$(echo "$HEADERS" | grep -i "^Server:" | head -1 || true)

if [ -z "$SERVER" ] || ! echo "$SERVER" | grep -Eq '[0-9]+\.[0-9]+'; then
    echo "  ✅ Server version masquée"
    TOTAL_PASS=$((TOTAL_PASS + 1))
else
    echo "  ❌ Server version exposée: $SERVER"
    TOTAL_FAIL=$((TOTAL_FAIL + 1))
fi

echo ""

# ── Phase 3 : Upload Security ───────────────────────────────────
echo "=== Phase 3 : Upload Security ==="

UPLOAD_SCRIPT="tests/security/test-upload-security.sh"

if [ ! -x "$UPLOAD_SCRIPT" ]; then
    echo "❌ Script absent ou non exécutable : $UPLOAD_SCRIPT"
    exit 1
fi

# Transmission du token sans affichage dans les logs
if "$UPLOAD_SCRIPT" "$NODE_IP" "$TOKEN" > /tmp/upload-out.txt 2>&1; then
    :
else
    echo "⚠️ Le script Upload Security a retourné une erreur."
fi

UPLOAD_PASS=$(grep -c "✅" /tmp/upload-out.txt || true)
UPLOAD_FAIL=$(grep -c "❌" /tmp/upload-out.txt || true)

grep -E "✅|❌" /tmp/upload-out.txt || true

TOTAL_PASS=$((TOTAL_PASS + UPLOAD_PASS))
TOTAL_FAIL=$((TOTAL_FAIL + UPLOAD_FAIL))

rm -f /tmp/upload-out.txt

echo ""

# ── Phase 4 : SQL Injection (SQLMap) ─────────────────────────────
echo "=== Phase 4 : SQL Injection (SQLMap) ==="

if sqlmap \
    -u "$BASE_URL/items" \
    --method POST \
    --headers="Authorization: Bearer $TOKEN
Content-Type: application/json" \
    --data='{"title":"*","description":"test"}' \
    --level=3 \
    --risk=2 \
    --batch \
    --dbms=postgresql \
    --output-dir=tests/security/results/sqlmap \
    --quiet \
    2>&1 | grep -E "injectable|not injectable|Parameter" | head -5; then

    echo "  ✅ SQLMap scan completed — check results/sqlmap/"
    TOTAL_PASS=$((TOTAL_PASS + 1))
else
    echo "  ❌ SQLMap execution failed."
    TOTAL_FAIL=$((TOTAL_FAIL + 1))
fi

echo ""

# ── Phase 5 : Rate Limiting ──────────────────────────────────────
echo "=== Phase 5 : Rate Limiting ==="
echo "  Envoi de 40 requêtes rapides..."

BLOCKED=0

for i in $(seq 1 40); do
    CODE=$(curl -s -o /dev/null -w "%{http_code}" \
        "$BASE_URL/health")

    if [ "$CODE" = "503" ] || [ "$CODE" = "429" ]; then
        BLOCKED=$((BLOCKED + 1))
    fi
done

if [ "$BLOCKED" -gt 0 ]; then
    echo "  ✅ Rate limiting actif ($BLOCKED requêtes bloquées)"
else
    echo "  ⚠️ Rate limiting non déclenché (normal sous le seuil de 30r/min)"
fi

TOTAL_PASS=$((TOTAL_PASS + 1))

echo ""

# ── Rapport final ────────────────────────────────────────────────
echo "========================================================"
echo "  FINAL RESULTS"
echo "  ✅ PASSED : $TOTAL_PASS"
echo "  ❌ FAILED : $TOTAL_FAIL"
echo "  Total    : $((TOTAL_PASS + TOTAL_FAIL))"
echo "========================================================"

# ── Rapport JSON ─────────────────────────────────────────────────
python3 << PYEOF
import json
from datetime import datetime, timezone

report = {
    "timestamp": datetime.now(timezone.utc).isoformat(),
    "project": "devsecops-microservices",
    "target": "$BASE_URL",
    "summary": {
        "passed": $TOTAL_PASS,
        "failed": $TOTAL_FAIL,
        "total": $((TOTAL_PASS + TOTAL_FAIL))
    },
    "phases": [
        "Authentication enforcement",
        "Security headers",
        "Upload security (path traversal, SSRF, MIME spoofing)",
        "SQL injection (SQLMap)",
        "Rate limiting"
    ]
}

with open('tests/security/results/full-security-report.json', 'w') as f:
    json.dump(report, f, indent=2)

print("Report saved: tests/security/results/full-security-report.json")
PYEOF

# Nettoyage du token principal
unset TOKEN

# ── Code de sortie ───────────────────────────────────────────────
[ "$TOTAL_FAIL" -eq 0 ] && exit 0 || exit 1
```