#!/usr/bin/env bash
# Test de bout en bout du dépôt de fichiers (DocVault).
# Prérequis : BASE (gateway) et MinIO joignable à PUBLIC_HOST (port-forward).
# Aucun secret n'est affiché. À lancer uniquement contre votre propre environnement.
set -u
BASE="${BASE:?définir BASE, par exemple http://127.0.0.1:8080}"
PUBLIC_HOST="${PUBLIC_HOST:-localhost:9000}"
DELAY="${DELAY:-2.2}"   # la gateway limite à 30 requêtes par minute
for t in curl jq sha256sum openssl; do command -v "$t" >/dev/null || { echo "outil manquant : $t"; exit 2; }; done
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
fail=0

check() { if [ "$2" = "$3" ]; then echo "OK    $1"; else echo "ÉCHEC $1 (attendu $2, obtenu $3)"; fail=1; fi; }
info()  { echo "INFO  $1 : $2"; }
req() { # méthode chemin [jeton] [json]
  local args=(-s -o "$tmp/body.json" -w '%{http_code}' -X "$1" "$BASE$2")
  [ -n "${3:-}" ] && args+=(-H "Authorization: Bearer $3")
  [ -n "${4:-}" ] && args+=(-H 'Content-Type: application/json' -d "$4")
  sleep "$DELAY"; CODE=$(curl "${args[@]}")
}
new_user() { # nom_variable_jeton nom_variable_email
  local email pw tok
  email="e2e-$(openssl rand -hex 4)@example.com"; pw="$(openssl rand -hex 12)Aa1"
  req POST /auth/register "" "{\"email\":\"$email\",\"password\":\"$pw\"}"
  [ "$CODE" = 201 ] || { echo "ARRÊT : inscription refusée ($CODE)"; exit 1; }
  sleep "$DELAY"; tok=$(curl -s -X POST "$BASE/auth/token" -d "username=$email&password=$pw" | jq -r .access_token)
  [ "${#tok}" -gt 80 ] || { echo "ARRÊT : jeton non obtenu"; exit 1; }
  printf -v "$1" '%s' "$tok"; printf -v "$2" '%s' "$email"
}
initiate() { # jeton fichier hash_déclaré
  req POST /files/initiate "$1" "{\"original_name\":\"e2e.txt\",\"size_bytes\":$(stat -c%s "$2"),\"mime_type\":\"text/plain\",\"sha256_hash\":\"$3\"}"
}
upload() { curl -s -o /dev/null -w '%{http_code}' -X PUT --upload-file "$1" "$(jq -r .presigned_url "$tmp/body.json")"; }

new_user A EA; new_user B EB; new_user C EC
printf 'document DocVault %s\n' "$(openssl rand -hex 8)" > "$tmp/doc.txt"
H=$(sha256sum "$tmp/doc.txt" | cut -d' ' -f1)

echo "== Contrôle positif"
initiate "$A" "$tmp/doc.txt" "$H"; check "initiate" 201 "$CODE"
FID=$(jq -r .file_id "$tmp/body.json")
check "URL signée avec l'adresse publique" "$PUBLIC_HOST" "$(jq -r .presigned_url "$tmp/body.json" | sed -E 's#^https?://([^/]*)/.*#\1#')"
check "envoi sur MinIO" 200 "$(upload "$tmp/doc.txt")"
req POST "/files/$FID/complete" "$A"; check "complete" 200 "$CODE"
check "statut ready" ready "$(jq -r .status "$tmp/body.json")"
[ "$fail" = 0 ] || { echo "ARRÊT : le contrôle positif a échoué, les tests négatifs ne sont pas interprétables"; exit 1; }

echo "== Contrôles négatifs"
req POST /files/initiate "" '{}';                           check "sans jeton refusé" 401 "$CODE"
req POST /files/initiate "$(openssl rand -hex 40)" '{}';    check "jeton invalide refusé" 401 "$CODE"

initiate "$A" "$tmp/doc.txt" "$H"; F2=$(jq -r .file_id "$tmp/body.json"); upload "$tmp/doc.txt" >/dev/null
req POST "/files/$F2/complete" "$B"; check "complete par un autre utilisateur refusé" 404 "$CODE"
req POST "/files/$F2/complete" "$A"; check "le propriétaire peut finaliser" 200 "$CODE"

initiate "$A" "$tmp/doc.txt" "$(openssl rand -hex 32)"; F3=$(jq -r .file_id "$tmp/body.json"); upload "$tmp/doc.txt" >/dev/null
req POST "/files/$F3/complete" "$A"; check "hash déclaré faux : intégrité refusée" 422 "$CODE"
req POST "/files/$F3/complete" "$A"; check "fichier corrompu non finalisable" 404 "$CODE"

req POST /share "$B" "{\"file_id\":\"$FID\",\"recipient_email\":\"$EB\"}"; check "partage du fichier d'un autre refusé" 404 "$CODE"
req POST /share "$A" "{\"file_id\":\"$FID\",\"recipient_email\":\"$EB\"}"; check "partage par le propriétaire" 201 "$CODE"
TOK=$(jq -r .token "$tmp/body.json")
req GET "/download/$(openssl rand -hex 32)" "$A"; check "jeton de partage inconnu" 404 "$CODE"
req GET "/download/$TOK";                         check "téléchargement sans authentification refusé" 401 "$CODE"

echo "== Constats (non bloquants)"
req GET "/download/$TOK" "$B"; check "destinataire autorisé" 200 "$CODE"
req GET "/download/$TOK" "$C"; check "tiers non autorisé" 403 "$CODE"

echo "== Vérification d'intégrité"
req PATCH "/download/$TOK/verify" "$C" '{"integrity_verified":true}'
check "tiers interdit de modifier l'intégrité" 403 "$CODE"

req PATCH "/download/$TOK/verify" "$B" '{"integrity_verified":true}'
check "destinataire autorisé à déclarer l'intégrité" 200 "$CODE"

req PATCH "/download/$TOK/verify" "$B" '{}'
check "champ integrity_verified obligatoire" 400 "$CODE"

[ "$fail" = 0 ] && echo "RÉSULTAT : tous les contrôles passent"
exit "$fail"
