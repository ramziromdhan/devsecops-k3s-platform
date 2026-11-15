# Conception RBAC (DocVault)

Statut : implémenté sur `main`.

## 1. Décisions

| # | Décision | Raison |
|---|---|---|
| 1 | Deux rôles, `user` et `admin`. La base `auth-db` fait foi | Les routes d'administration d'`auth-service` lisent le rôle en base : désactiver un compte y est immédiat |
| 2 | Inscription : rôle `user` imposé côté serveur. Un champ `role` envoyé est ignoré, compté et journalisé | Le client ne choisit jamais son rôle |
| 3 | Jeton : `sub`, `exp`, `role`. `app-service` ne consulte pas `auth-service` | Pas de dépendance synchrone entre services |
| 4 | Rôle absent, inconnu ou non textuel : `user`. Seule la chaîne exacte `admin` donne les droits | Échec fermé |
| 5 | Promotion par SQL manuel uniquement, sans variable `ADMIN_EMAIL` | L'e-mail n'est pas vérifié : le premier inscrit avec cette adresse deviendrait administrateur |
| 6 | Compte désactivé : refusé à la connexion et par `get_current_user`, avec le même message qu'un mauvais mot de passe | L'état du compte n'est pas révélé |
| 7 | PATCH de statut : auto-modification interdite, verrou `FOR UPDATE` sur les administrateurs actifs | Deux administrateurs ne peuvent pas se désactiver mutuellement en parallèle |
| 8 | Durée du jeton : 15 minutes | Réduit la fenêtre des limites 1 et 2 |
| 9 | Migration idempotente au démarrage (`ADD COLUMN IF NOT EXISTS`, contrainte `CHECK`, verrou consultatif) | `create_all()` ne modifie pas une table existante |

## 2. Routes

| Route | Service | Rôle requis | Source du rôle | Refus |
|---|---|---|---|---|
| POST /auth/register | auth | aucun | imposé `user` | 400 |
| POST /auth/token | auth | aucun | base | 401 (identifiants ou compte désactivé) |
| GET /auth/me | auth | connecté | base | 401 |
| GET /auth/admin/users | auth | admin | base | 401, 403 |
| PATCH /auth/admin/users/{id}/status | auth | admin | base | 400 (soi-même), 403, 404, 409, 422 |
| GET /admin/items | app | admin | jeton | 401, 403 |
| /items | app | connecté | non utilisé | 401, 404 (objet d'autrui) |

## 3. Journal et métriques

Événements JSON : `register_role_ignored`, `authz_denied`, `login_failed` (raison), `admin_status_refused`, `admin_status_changed`, `admin_items_listed`. Aucun e-mail, mot de passe ni jeton.
Métriques : `auth_authz_denied_total{reason}`, `auth_login_failed_total{reason}`, `auth_register_role_attempt_total`, `app_authz_denied_total{reason}`.

## 4. Menaces couvertes

| Menace (STRIDE) | Contrôle | Preuve |
|---|---|---|
| Élévation de privilège : rôle choisi à l'inscription | Rôle imposé, champ ignoré | smoke : « role=admin ignoré » |
| Usurpation : jeton falsifié, expiré, `alg: none` | Algorithme figé, `exp` et `sub` obligatoires | tests unitaires |
| Élévation : jeton `admin` forgé avec le secret | Routes `auth-service` : rôle relu en base | smoke : « jeton forgé refusé » |
| Répudiation | Journal d'audit des actions d'administration | événements ci-dessus |
| Divulgation : état d'un compte | Message de connexion identique | smoke |

OWASP : A01 contrôle d'accès, A07 authentification, A09 journalisation (numéros identiques dans les éditions 2021 et 2025 d'après ma connaissance : à confirmer sur owasp.org).

## 5. Limites connues

1. Un JWT déjà émis reste utilisable jusqu'à son expiration (15 minutes), même après désactivation du compte, car `app-service` ne valide que le jeton.
2. Idem pour une rétrogradation : `/admin/items` accepte le rôle copié dans le jeton jusqu'à son expiration.
3. Le secret HS256 est partagé entre services : tout service qui le possède peut signer un jeton `admin`, accepté par `app-service`. Alternative : RS256, où seul `auth-service` détient la clé privée.
4. La migration s'exécute avec l'utilisateur applicatif de la base ; en production, un compte de migration distinct serait préférable.
5. L'e-mail n'est pas vérifié à l'inscription.
6. Le journal d'audit n'est pas protégé contre une modification par quelqu'un qui a accès aux logs.
7. La branche « dernier administrateur » (409) n'est pas atteignable par l'API, car l'auto-modification est interdite ; elle sert de garde-fou.

## 6. Tests

`tests/rbac/test_roles.py` (unitaire, sans base, lancé par la CI) et `tests/rbac/auth-smoke.sh` (PostgreSQL jetable : migration d'une ancienne table, course entre deux administrateurs, jeton forgé).
