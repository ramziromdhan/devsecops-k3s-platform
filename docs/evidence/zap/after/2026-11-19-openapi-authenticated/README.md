# ZAP API Authenticated Scan — AFTER

Date : 2026-11-19
Environnement : Kubernetes staging
Cible : http://192.168.1.150:30081
Scanner : OWASP ZAP
Mode : API Scan avec import OpenAPI
Authentification : JWT via zap-auth-hook.py

## Couverture

- 8 routes distinctes dans OpenAPI
- 9 opérations HTTP
- 14 URL importées
- 56 URL traitées par ZAP

## Résultats

- FAIL : 0
- WARN : 2 types
- PASS : 119

### Alertes restantes

1. Unexpected Content-Type was returned
   - 37 instances
   - Principalement des réponses HTML sur des chemins inexistants,
     des erreurs HTTP et des URL générées pendant le scan.

2. Cross-Origin-Resource-Policy Header Missing or Invalid
   - 4 instances
   - GET /auth/me
   - GET /items
   - POST /auth/register
   - POST /items

### Limites d'interprétation

- Les réponses 403 sur les routes administrateur sont cohérentes
  avec l'utilisation d'un compte standard.
- Les réponses 429 indiquent une limitation de débit.
- PASS signifie que la règle ZAP correspondante n'a pas détecté
  de problème ; cela ne prouve pas l'absence de toute vulnérabilité.

## Fichiers

- report.html : rapport lisible
- report.json : résultats exploitables
- zap.log : journal du scan
- docvault-openapi-staging.json : spécification utilisée
