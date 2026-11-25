# DocVault — Plateforme DevSecOps de Partage Sécurisé de Documents sur Kubernetes (k3s)

[![Kubernetes](https://img.shields.io/badge/Kubernetes-k3s-326CE5?logo=kubernetes&logoColor=white)](#6-architecture-kubernetes)
[![Helm](https://img.shields.io/badge/Helm-3.17.3-0F1689?logo=helm&logoColor=white)](#6-architecture-kubernetes)
[![GitLab CI](https://img.shields.io/badge/GitLab-CI%2FCD-FC6D26?logo=gitlab&logoColor=white)](#8-approche-devsecops-et-cicd)
[![Security](https://img.shields.io/badge/DevSecOps-Trivy%20%7C%20Cosign%20%7C%20Kyverno%20%7C%20ZAP-2EA44F)](#9-sécurité-de-la-chaîne-dapprovisionnement-logicielle)

> **Projet de Fin d'Études (PFE) — LinSoft 2026**
> Plateforme microservices de partage sécurisé de documents intégrant une chaîne DevSecOps complète : analyse statique, gestion des secrets, scan de conteneurs, signature cryptographique, contrôle d'admission Kubernetes, tests dynamiques authentifiés et supervision d'exécution.

---

## Table des matières

1. [Présentation du projet](#1-présentation-du-projet)
2. [Fonctionnalités principales](#2-fonctionnalités-principales)
3. [Technologies et outils utilisés](#3-technologies-et-outils-utilisés)
4. [Architecture globale](#4-architecture-globale)
5. [Architecture applicative](#5-architecture-applicative)
6. [Architecture Kubernetes](#6-architecture-kubernetes)
7. [Sécurité applicative](#7-sécurité-applicative)
8. [Approche DevSecOps et CI/CD](#8-approche-devsecops-et-cicd)
9. [Sécurité de la chaîne d'approvisionnement logicielle](#9-sécurité-de-la-chaîne-dapprovisionnement-logicielle)
10. [Détection et supervision de la sécurité](#10-détection-et-supervision-de-la-sécurité)
11. [Tests et validation](#11-tests-et-validation)
12. [Audit de sécurité et démarche avant/après](#12-audit-de-sécurité-et-démarche-avantaprès)
13. [Installation et configuration](#13-installation-et-configuration)
14. [Déploiement et mise en production](#14-déploiement-et-mise-en-production)
15. [Structure du dépôt](#15-structure-du-dépôt)
16. [Exploitation et dépannage](#16-exploitation-et-dépannage)
17. [Résultats et apports du projet](#17-résultats-et-apports-du-projet)
18. [Limites et perspectives](#18-limites-et-perspectives)
19. [Conclusion](#19-conclusion)

---

## 1. Présentation du projet

### Identification
- **Nom du projet :** DocVault (`devsecops-k3s-platform`)
- **Contexte académique et technique :** Projet de Fin d'Études (PFE) réalisé dans le cadre d'un stage d'ingénierie DevSecOps (LinSoft, 2026).

### Problématique
Le partage de documents sensibles en entreprise expose fréquemment les organisations à quatre risques majeurs :
1. **Exposition des données en transit ou au stockage :** absence de contrôle d'accès strict par destinataire ou fuite de jetons dans les journaux.
2. **Altération non détectée des fichiers :** impossibilité pour le destinataire de vérifier l'intégrité cryptographique d'un document téléchargé.
3. **Défaillances d'autorisation (Broken Access Control) :** élévation de privilèges à l'inscription ou usurpation d'identité via des jetons **JWT** (*JSON Web Token*) mal validés.
4. **Déploiement d'artefacts non maîtrisés :** exécution en production d'images Docker contenant des vulnérabilités critiques, non signées ou exécutées avec les privilèges `root`.

### Objectifs principaux et objectifs de sécurité
- **Objectifs fonctionnels :** fournir une application web moderne permettant l'authentification, le dépôt de fichiers volumineux par URL pré-signées (MinIO), la génération de liens de partage à durée et quota limités, la vérification d'intégrité côté client, et une interface d'administration.
- **Objectifs de sécurité :** appliquer le principe de **défense en profondeur** (*Defense in Depth*) du code source jusqu'au cluster Kubernetes (isolation réseau par `NetworkPolicy`, moindre privilège, politique de sécurité de contenu `CSP`, blocage des vulnérabilités `HIGH`/`CRITICAL`, signature Cosign vérifiée à l'admission par Kyverno).

### Valeur ajoutée de l'approche DevSecOps
Plutôt que de réaliser un audit ponctuel en fin de projet, les contrôles de sécurité sont automatisés et rendus **bloquants** à chaque étape du pipeline GitLab CI/CD (*Shift-Left Security*), puis complétés par des contrôles à l'admission et à l'exécution sur Kubernetes k3s.

### Public cible
- **Utilisateurs finaux :** collaborateurs échangeant des documents confidentiels avec contrôle de destinataire et preuve d'intégrité.
- **Administrateurs :** gestion des comptes utilisateurs (activation/désactivation) et supervision des éléments.
- **Équipes DevSecOps / Jury technique :** démonstration reproductible d'une architecture microservices durcie sur k3s.

---

## 2. Fonctionnalités principales

| Catégorie | Fonctionnalité | État réel | Référence dans le dépôt |
|---|---|---|---|
| **Authentification & Utilisateurs** | Inscription (`POST /auth/register`) avec rôle `user` imposé côté serveur | **Implémentée** | [services/auth-service/app/main.py](services/auth-service/app/main.py) |
| **Authentification & Utilisateurs** | Connexion OAuth2 Password (`POST /auth/token`) et profil (`GET /auth/me`) | **Implémentée** | [services/auth-service/app/main.py](services/auth-service/app/main.py) |
| **Authentification & Utilisateurs** | Pages React `/login`, `/signup`, `/profile` | **Implémentée** | [frontend/src/pages/](frontend/src/pages/) |
| **Rôles & Permissions (RBAC)** | Rôles `user` et `admin` persistés en base `auth-db` avec contrainte `CHECK` | **Implémentée** | [docs/design/rbac.md](docs/design/rbac.md) |
| **Rôles & Permissions (RBAC)** | Contrôle de propriété des ressources (`/items`, `/share`) | **Implémentée** | [services/app-service/app/main.py](services/app-service/app/main.py) |
| **Gestion des documents** | Upload en 3 étapes (`initiate` → `PUT` MinIO → `complete`) et calcul SHA-256 | **Implémentée** | [services/file-service/internal/handler/upload.go](services/file-service/internal/handler/upload.go) |
| **Gestion des documents** | Gestion d'éléments métier (`GET/POST/DELETE /items`) | **Implémentée** | [services/app-service/app/main.py](services/app-service/app/main.py) |
| **Partage sécurisé** | Génération de jeton aléatoire 256 bits (`POST /share`), expiration et `max_downloads` | **Implémentée** | [services/file-service/internal/handler/share.go](services/file-service/internal/handler/share.go) |
| **Partage sécurisé** | Restriction stricte au destinataire authentifié (`recipient_email`) | **Implémentée** | [services/file-service/internal/handler/download.go](services/file-service/internal/handler/download.go) |
| **Vérification d'intégrité** | Calcul SHA-256 côté navigateur (`js-sha256`) et enregistrement (`PATCH /download/:token/verify`) | **Implémentée** | [frontend/src/utils/crypto.ts](frontend/src/utils/crypto.ts) |
| **Administration** | Liste des utilisateurs et activation/désactivation (`PATCH /auth/admin/users/{id}/status`) | **Implémentée** | [services/auth-service/app/main.py](services/auth-service/app/main.py) |
| **Administration** | Liste globale des éléments (`GET /admin/items`) et vues React `/admin/users`, `/admin/items` | **Implémentée** | [frontend/src/pages/admin/](frontend/src/pages/admin/) |
| **Sécurité & Supervision** | Métriques Prometheus (`/metrics`) et règles d'alerte (`AlertingRules`) | **Implémentée** | [monitoring/prometheus/](monitoring/prometheus/) |
| **Sécurité & Supervision** | Règles de détection runtime Falco | **Partielle** (règles versionnées, déploiement cluster externe) | [falco/custom-rules.yaml](falco/custom-rules.yaml) |
| **Sécurité & Supervision** | Import des rapports vers DefectDojo | **Partielle** (scripts présents, serveur externe) | [monitoring/defectdojo/](monitoring/defectdojo/) |
| **Sécurité & Supervision** | Corrélation SIEM (Wazuh) et automatisation SOAR (n8n) | **Non implémentée dans ce dépôt** (aucun manifest/workflow versionné) | — |

---

## 3. Technologies et outils utilisés

| Technologie | Version vérifiée dans le dépôt | Rôle dans le projet | Justification du choix |
|---|---|---|---|
| **React / TypeScript / Vite** | React `18.3.1`, TS `~5.6.2`, Vite `^6.0.1` | Interface web SPA (*Single Page Application*) | Typage strict, build rapide en actifs statiques servis par Nginx sans Node.js en production |
| **Tailwind CSS & Lucide React** | Tailwind `^3.4.16`, Lucide `^0.468.0` | Design système et iconographie | CSS minimal compilé à la volée, aucun style externe requis (compatible CSP stricte) |
| **js-sha256** | `^1.1.0` | Calcul d'empreinte SHA-256 côté client | Vérification cryptographique d'intégrité indépendante dans le navigateur |
| **FastAPI (Python)** | Python `3.12-slim`, FastAPI `0.162.2` | Microservices `auth-service` et `app-service` | Validation Pydantic stricte, génération native de schémas OpenAPI (utilisés par ZAP) |
| **Go / Gin** | Go `1.26.11`, Gin `v1.12.0` | Microservice `file-service` | Faible empreinte mémoire, binaire statique exécuté sur image `scratch` sans shell |
| **PostgreSQL** | `15-alpine` | Persistance relationnelle (`auth-db`, `app-db`) | Isolation par base de données, contraintes d'intégrité (`CHECK`) et verrous transactionnels |
| **MinIO** | `RELEASE.2024-12-18T13-15-44Z` | Stockage objet compatible S3 | Dépôt/téléchargement direct par URL pré-signées sans saturer les microservices |
| **Nginx** | `alpine` (Gateway) / `1.27-alpine` (Frontend) | API Gateway unique et serveur statique SPA | Rate limiting, en-têtes de sécurité, masquage des jetons dans les logs JSON |
| **Kubernetes (k3s) & Helm** | Helm `3.17.3` | Orchestration et packaging des déploiements | Déploiements reproductibles entre `devsecops-staging` et `devsecops-prod` |
| **GitLab CI/CD & BuildKit** | BuildKit `v0.34.1-rootless` | Intégration et déploiement continus | Construction d'images sans démon Docker privilégié (*rootless*) |
| **Gitleaks / Semgrep / Bandit** | Gitleaks `v8.30.1`, Semgrep `1.183.0`, Bandit `1.9.4` | Détection de secrets et analyse statique (SAST) | Détection précoce des fuites de secrets et failles de code Python |
| **Checkov** | `3.4.5` | Analyse IaC (*Infrastructure as Code*) des charts Helm | Vérification des bonnes pratiques Kubernetes (non-root, probes, capabilities) |
| **Trivy** | `0.76.1` | Scan de vulnérabilités (dépendances & images Docker) | Blocage automatique des CVE `HIGH`/`CRITICAL` corrigibles |
| **Cosign & Kyverno** | Cosign (`alpine:edge`), Kyverno `kyverno.io/v1` | Signature cryptographique et contrôle d'admission | Garantie qu'aucune image non signée n'est admise sur le cluster |
| **OWASP ZAP** | `ghcr.io/zaproxy/zaproxy:stable` | Tests de sécurité dynamiques (DAST complet & OpenAPI) | Vérification automatisée de l'application déployée en staging |
| **Prometheus & Falco** | `ServiceMonitor`, `PrometheusRule`, Falco | Métriques applicatives et détection runtime | Surveillance des échecs d'authentification et comportements anormaux |

---

## 4. Architecture globale

L'architecture repose sur un **point d'entrée réseau unique** (Nginx Gateway) qui expose les routes applicatives et les API tout en isolant l'ensemble des microservices et bases de données dans un réseau Kubernetes cloisonné.

```mermaid
flowchart TD
    User["Navigateur / Client HTTP"] -->|HTTP NodePort 30080 Prod / 30081 Staging| GW["Nginx API Gateway (ClusterIP/NodePort :8080)"]

    subgraph K8S["Cluster Kubernetes k3s (devsecops-prod / devsecops-staging)"]
        direction TB
        KYV["Kyverno (Admission Control: Signatures, Non-Root, CVE)"] -.->|Contrôle à la création des Pods| GW

        GW -->|"Routes SPA (/, /login, /workspace, ...)"| FE["frontend (Nginx 1.27-alpine :8080)"]
        GW -->|"/auth/*"| AUTH["auth-service (FastAPI :8001)"]
        GW -->|"/items, /admin/*"| APP["app-service (FastAPI :8002)"]
        GW -->|"/files/*, /share, /download/*, /upload (API)"| FILE["file-service (Go/Gin :8003)"]

        AUTH -->|TCP :5432| AUTHDB[("auth-db PostgreSQL 15")]
        APP -->|TCP :5432| APPDB[("app-db PostgreSQL 15")]
        FILE -->|TCP :5432| APPDB
        FILE -->|API S3 :9000| MINIO[("MinIO Object Storage :9000")]
    end

    User -->|"PUT / GET URL pré-signée (Staging NodePort 30900)"| MINIO

    subgraph SEC["Supervision & Sécurité Runtime"]
        PROM["Prometheus (namespace monitoring)"] -->|Scrape /metrics :15s| AUTH
        PROM -->|Scrape /metrics :15s| APP
        PROM -->|Scrape /metrics :15s| FILE
        FALCO["Falco (Règles custom-rules.yaml)"] -.->|Événements noyau / conteneurs| K8S
    end
```

---

## 5. Architecture applicative

### Communication inter-services

```mermaid
flowchart LR
    GW["Nginx Gateway :8080"]
    FE["frontend :8080"]
    AUTH["auth-service :8001"]
    APP["app-service :8002"]
    FILE["file-service :8003"]
    AUTHDB[("auth-db :5432")]
    APPDB[("app-db :5432")]
    MINIO[("minio :9000")]

    GW -->|"Fichiers statiques SPA"| FE
    GW -->|"/auth/*"| AUTH
    GW -->|"/items, /admin/*"| APP
    GW -->|"/files/*, /share, /download/*"| FILE

    AUTH --> AUTHDB
    APP --> APPDB
    FILE --> APPDB
    FILE --> MINIO
```

### Détail des composants

1. **Frontend (`frontend/`)**
   - **Responsabilité :** Interface utilisateur SPA (tableau de bord, upload chiffré/haché, gestion des partages, téléchargement avec vérification SHA-256, administration).
   - **Technologies :** React 18, TypeScript, Vite, Tailwind CSS, `js-sha256`, servi par Nginx `1.27-alpine` sur le port `8080`.
   - **Communication :** Effectue des appels relatifs (`VITE_API_BASE_URL || ''`) vers la même origine (le Gateway Nginx).
   - **Sécurité :** Aucun secret embarqué, utilisateur non-root (`UID 101`), `readOnlyRootFilesystem: true`, `Nginx` limité aux fichiers statiques (`try_files`).

2. **API Gateway (`gateway/nginx.conf` & `helm/gateway/`)**
   - **Responsabilité :** Point d'entrée unique, routage L7, limitation de débit (*rate limiting*), injection des en-têtes de sécurité HTTP, journalisation JSON structurée.
   - **Interfaces :** Port interne `8080`, exposé par Service `NodePort` (`30080` en production, `30081` en staging).
   - **Sécurité :** `server_tokens off`, masquage des jetons de téléchargement dans les logs (`~^/download/` → `"/download/[REDACTED]"`), rate limiting (`5r/m` sur `/auth/token`, `30r/m` sur les API en prod), CSP restrictive adaptée à la SPA React.

3. **Auth Service (`services/auth-service/`)**
   - **Responsabilité :** Inscription, authentification, émission de jetons JWT `HS256` (validité 15 min), gestion administrative des comptes.
   - **Endpoints clés :** `POST /auth/register`, `POST /auth/token`, `GET /auth/me`, `GET /auth/admin/users`, `PATCH /auth/admin/users/{user_id}/status`, `GET /health`, `GET /metrics`.
   - **Dépendances :** `auth-db` (PostgreSQL).
   - **Sécurité :** Hachage `bcrypt`, rôle `user` forcé à l'inscription, lecture du rôle en base sur les routes admin, verrou SQL `FOR UPDATE` empêchant la désactivation simultanée du dernier administrateur, image finale `scratch` non-root (`UID 1001`).

4. **App Service (`services/app-service/`)**
   - **Responsabilité :** Gestion des ressources métier (`items`) et vue d'audit administrateur.
   - **Endpoints clés :** `GET /items`, `POST /items`, `DELETE /items/{item_id}`, `GET /admin/items`, `GET /health`, `GET /metrics`.
   - **Dépendances :** `app-db` (PostgreSQL), validation autonome des JWT via la clé partagée `JWT_SECRET_KEY`.
   - **Sécurité :** Filtrage systématique par `owner_email` issu du claim `sub` du JWT ; validation stricte de la présence de `exp` et `sub`.

5. **File Service (`services/file-service/`)**
   - **Responsabilité :** Orchestration des transferts MinIO, calcul et stockage des empreintes SHA-256, création et validation des liens de partage.
   - **Endpoints clés :** `POST /files/initiate`, `POST /files/:id/presign-part`, `POST /files/:id/complete`, `POST /share`, `GET /download/:token`, `PATCH /download/:token/verify`, `GET /upload`, `POST /upload`, `GET /health`, `GET /metrics`.
   - **Dépendances :** `app-db` (tables `files`, `share_links`, `download_logs` via [001_init.sql](services/file-service/migrations/001_init.sql)) et `minio` (`:9000`).
   - **Sécurité :** Binaire Go compilé statiquement dans une image `scratch` (`USER 1001:1001`), jetons de partage générés via `crypto/rand` (32 octets / 64 hex), vérification stricte de `recipient_email`.

6. **Bases de données et stockage (`helm/auth-db/`, `helm/app-db/`, `helm/minio/`)**
   - **`auth-db` :** PostgreSQL `15-alpine`, base `authdb`, PVC `1Gi`.
   - **`app-db` :** PostgreSQL `15-alpine`, base `appdb`, PVC `1Gi` (partagée entre `app-service` et `file-service`).
   - **`minio` :** Stockage objet S3, bucket `uploads`, PVC `5Gi`. En staging ([helm/minio/values-staging.yaml](helm/minio/values-staging.yaml)), un service `NodePort 30900` permet aux navigateurs d'exécuter les `PUT` pré-signés directement vers MinIO.

---

## 6. Architecture Kubernetes

Le cluster **k3s** sépare les environnements par namespaces (`devsecops-staging` et `devsecops-prod`) et déploie chaque brique via **10 charts Helm indépendants** situés dans [helm/](helm/).

```mermaid
flowchart TB
    subgraph NS["Namespace devsecops-prod / devsecops-staging"]
        subgraph ING["Exposition externe unique"]
            SVC_GW["Service gateway (NodePort 30080/30081)"] --> POD_GW["Pod gateway (:8080)"]
        end

        subgraph WORKLOADS["Microservices & Frontend (ClusterIP)"]
            SVC_FE["Service frontend (:8080)"] --> POD_FE["Pod frontend (UID 101, RO FS)"]
            SVC_AUTH["Service auth-service (:8001)"] --> POD_AUTH["Pod auth-service (UID 1001, RO FS)"]
            SVC_APP["Service app-service (:8002)"] --> POD_APP["Pod app-service (UID 1001, RO FS)"]
            SVC_FILE["Service file-service (:8003)"] --> POD_FILE["Pod file-service (UID 1001, scratch)"]
        end

        subgraph DATA["Couche Données & Stockage (PVC)"]
            SVC_ADB["Service auth-db (:5432)"] --> POD_ADB["Pod auth-db (PVC 1Gi)"]
            SVC_APPDB["Service app-db (:5432)"] --> POD_APPDB["Pod app-db (PVC 1Gi)"]
            SVC_MINIO["Service minio (:9000/:9001)"] --> POD_MINIO["Pod minio (PVC 5Gi)"]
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

### Isolation et gouvernance Kubernetes
- **Namespaces :** `devsecops-staging` (validation automatisée + DAST) et `devsecops-prod` (promotion manuelle). Les métriques sont collectées depuis le namespace `monitoring`.
- **RBAC et ServiceAccounts ([helm/rbac/](helm/rbac/)) :** comptes dédiés `auth-service-sa`, `app-service-sa`, `file-service-sa`, `gateway-sa` avec `automountServiceAccountToken: false` et aucun `Role`/`RoleBinding` supplémentaire (moindre privilège validé dans [docs/security/rbac-validation.md](docs/security/rbac-validation.md)). Note : le déploiement `gateway` et les bases utilisent encore `default` (point d'amélioration identifié).
- **NetworkPolicies ([helm/network-policies/](helm/network-policies/)) :** cloisonnement strict par défaut :
  - `netpol-gateway` : ingress externe autorisé, egress limité à `frontend:8080`, `auth-service:8001`, `app-service:8002`, `file-service:8003` et DNS `kube-system:53`.
  - `netpol-frontend` : ingress uniquement depuis `gateway:8080`, `egress: []` (aucun trafic sortant).
  - `netpol-auth-service`, `netpol-app-service`, `netpol-file-service`, `netpol-databases`, `netpol-minio`, `netpol-prometheus` : flux strictement limités aux ports et pods légitimes.
- **Secrets Kubernetes :** `gitlab-registry-auth`, `auth-db-secret`, `app-db-secret`, `jwt-secret`, `minio`, `file-service-secret` (créés dynamiquement par le pipeline à partir des variables protégées GitLab CI, jamais stockés en clair dans le dépôt).

---

## 7. Sécurité applicative

| Mécanisme | Implémentation vérifiée | Risque réduit | État |
|---|---|---|---|
| **Authentification JWT** | Algorithme figé `HS256`, secret ≥ 32 caractères obligatoire au démarrage, claims `exp` et `sub` requis | Usurpation de session, attaque `alg: none`, jetons perpétuels | **Implémenté** |
| **Expiration des tokens** | Durée de vie fixée à `15 minutes` dans `auth-service` | Réduction de la fenêtre d'exploitation en cas de vol de jeton | **Implémenté** |
| **RBAC fail-closed** | `normalize_role` n'accorde `admin` que sur égalité exacte `"admin"`, rôle relu en base sur `auth-service` | Élévation de privilèges à l'inscription ou via jeton périmé | **Implémenté** |
| **Contrôle de propriété** | Requêtes filtrées par `owner_email = email` (`/items`, `/share`) | IDOR (*Insecure Direct Object Reference*) | **Implémenté** |
| **Restriction destinataire** | `isAuthorizedRecipient()` compare en base `recipient_email` avec l'e-mail du JWT authentifié | Téléchargement d'un lien partagé par un autre utilisateur authentifié | **Implémenté** |
| **Intégrité SHA-256** | Empreinte enregistrée côté serveur et vérifiée côté client avant appel `PATCH /download/:token/verify` | Corruption ou altération silencieuse d'un fichier stocké/transmis | **Implémenté** |
| **Protection des logs** | Journalisation JSON sans mot de passe/jeton ; `map $request_uri $loggable_uri` masque `/download/<token>` | Divulgation de jetons de partage dans les journaux | **Implémenté** |
| **En-têtes HTTP de sécurité** | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cross-Origin-Resource-Policy: same-origin`, `CSP` | Clickjacking, MIME sniffing, XSS, fuite de référent | **Implémenté** |
| **Limitation de débit** | `limit_req_zone` Nginx (`5r/m` login, `30r/m` API en prod ; rehaussé uniquement en staging pour ZAP) | Force brute sur `/auth/token` et déni de service applicatif | **Implémenté** |
| **Révocation immédiate inter-services** | `app-service` et `file-service` valident le JWT de manière stateless sans interroger `auth-service` | Un jeton reste valide jusqu'à 15 min après désactivation du compte | **Limite connue** |

---

## 8. Approche DevSecOps et CI/CD

### Cycle de vie DevSecOps (de la conception à la production)

```mermaid
flowchart LR
    CONC["Conception & Modélisation des menaces (RBAC, STRIDE)"] --> DEV["Développement sécurisé (FastAPI, Go, React)"]
    DEV --> CI["Intégration & Analyses Statiques (Tests, Gitleaks, Semgrep, Bandit, Checkov)"]
    CI --> BUILD["Build Rootless & Scan Images (BuildKit, Trivy)"]
    BUILD --> SIGN["Chaîne de confiance (Cosign Sign & Verify)"]
    SIGN --> STG["Déploiement Staging & DAST (Helm k3s, ZAP Complet & OpenAPI)"]
    STG --> PROD["Promotion Production & Admission (Kyverno Enforce, k3s)"]
    PROD --> MON["Supervision Continue (Prometheus, Falco, DefectDojo)"]
```

### Pipeline GitLab CI/CD

Le pipeline défini dans [.gitlab-ci.yml](.gitlab-ci.yml) orchestre **9 stages** séquentiels et bloquants sur la branche protégée par défaut.

```mermaid
flowchart TD
    DEV["1. Développement & Commit Git"] --> CI["2. Déclenchement GitLab CI/CD (GIT_STRATEGY: clone)"]
    CI --> T1["Stage test: startup-and-jwt + generate-openapi"]
    T1 --> S1["Stage security: gitleaks, semgrep, bandit, trivy-deps, checkov-helm"]
    S1 -->|Succès| B1["Stage build: buildkit-images (4 images rootless)"]
    B1 --> SC1["Stage scan-images: Trivy HIGH/CRITICAL sur 4 images"]
    SC1 -->|0 CVE HIGH/CRITICAL| SG1["Stage sign: sign-images (Cosign + digest)"]
    SG1 --> V1["Stage verify: verify-images (cosign verify)"]
    V1 --> D1["Stage deploy: deploy-staging (Helm k3s)"]
    D1 --> DAST1["Stage security-dast: dast-staging + zap-api-staging"]
    DAST1 -->|0 FAIL bloquant| P1["Stage promote: deploy-production (Manuel)"]
```

### Catalogue des jobs du pipeline (`.gitlab-ci.yml`)

| Job | Stage | Outil(s) | Objectif & Critère d'échec | Artefacts |
|---|---|---|---|---|
| `startup-and-jwt` | `test` | Python 3.12, `pytest`/scripts | Exécute `test_jwt.py`, `test_roles.py`, `test_ownership.py`. Échec si une assertion échoue. | — |
| `generate-openapi` | `test` | Python 3.12, `make-openapi.py` | Génère et valide `openapi.json` à partir des apps FastAPI. | `openapi.json` |
| `gitleaks` | `security` | Gitleaks `v8.30.1` | Détecte tout secret dans le dépôt et l'historique (`--exit-code 1`). | `gitleaks-report.json` |
| `semgrep` | `security` | Semgrep `1.183.0` | Analyse SAST (`p/security-audit`, `p/owasp-top-ten`) sur `services/` (`--severity ERROR --error`). | `semgrep-report.json` |
| `bandit` | `security` | Bandit `1.9.4` | Analyse statique de sécurité Python sur `services/`. | `bandit-report.json` |
| `trivy-deps` | `security` | Trivy `0.76.1` | Scanne les dépendances de `services/` ; échoue sur `HIGH,CRITICAL` corrigeables. | `trivy-deps-report.json` |
| `checkov-helm` | `security` | Checkov `3.4.5` | Audite les charts `helm/` selon `.checkov.yaml` (`--framework helm`). | — |
| `buildkit-images` | `build` | BuildKit `v0.34.1-rootless` | Construit et pousse `auth-service`, `app-service`, `file-service`, `frontend` tagués `$CI_COMMIT_SHA`. | `*-metadata.json` |
| `scan-images` | `scan-images` | Trivy `0.76.1` | Scanne les 4 images poussées par digest ; échoue si CVE `HIGH,CRITICAL` corrigeable. | `trivy-*-image-report.json` |
| `sign-images` | `sign` | Cosign (`alpine:edge`) | Vérifie `cosign.pub`, signe les 4 digests avec `COSIGN_PRIVATE_KEY` (`--tlog-upload=false`). | `signed-images.env` |
| `verify-images` | `verify` | Cosign (`alpine:edge`) | Vérifie cryptographiquement les 4 signatures avant tout déploiement (`allow_failure: false`). | `verified-images.env` |
| `deploy-staging` | `deploy` | Helm `3.17.3`, `kubectl` | Déploie secrets, DBs, MinIO, RBAC, NetworkPolicies, les 4 services par digest et Gateway. | `staging.env` |
| `dast-staging` | `security-dast` | OWASP ZAP `stable` | `zap-full-scan.py` authentifié (`zap-auth-hook.py`) ; échoue si `FAIL` (`1`) ou `WARN` (`2`). | `zap-reports/` |
| `zap-api-staging` | `security-dast` | OWASP ZAP `stable` | `zap-api-scan.py` basé sur `openapi.json` (`-I` tolère WARN, échoue sur FAIL). | `zap-api-reports/` |
| `deploy-production` | `promote` | Helm `3.17.3`, `kubectl` | Déploiement manuel (`when: manual`) des 4 services par digest dans `devsecops-prod`. | — |

---

## 9. Sécurité de la chaîne d'approvisionnement logicielle

La chaîne d'approvisionnement garantit que seul un artefact construit par la CI, exempt de vulnérabilité bloquante et signé avec la clé du projet peut être déployé en production.

```mermaid
flowchart LR
    SRC["Code source Git"] --> BK["BuildKit Rootless"]
    BK --> IMG["Images Docker + Digests SHA-256"]
    IMG --> REG["GitLab Container Registry"]
    REG --> TRIVY["Trivy Scan (HIGH/CRITICAL bloquant)"]
    TRIVY --> COSIGN["Cosign Sign (Clé privée CI)"]
    COSIGN --> VERIF["Cosign Verify (cosign.pub)"]
    VERIF --> KYV["Kyverno Admission (verify-image-signature)"]
    KYV --> K8S["Déploiement k3s par Digest"]
```

### Contrôles d'admission Kyverno ([kyverno/](kyverno/))
1. **[verify-image-signature.yaml](kyverno/verify-image-signature.yaml) (`Enforce`) :** vérifie la signature Cosign à l'aide de la clé publique embarquée pour toute image `registry.gitlab.com/ramzy.romdhan/devsecops-k3s-platform/*` dans `devsecops-prod` et `devsecops-staging` (`verifyDigest: true`).
2. **[require-non-root.yaml](kyverno/require-non-root.yaml) (`Enforce`) :** impose `runAsNonRoot: true` et `allowPrivilegeEscalation: false` sur les Pods de `devsecops-prod` et `devsecops-staging`.
3. **[block-vulnerable-images.yaml](kyverno/block-vulnerable-images.yaml) (`Enforce`) :** bloque dans `devsecops-prod` les Pods portant une annotation `trivy.aquasec.com/critical-count > 0`.

> **Preuve d'exécution :** Les événements d'admission enregistrés dans [docs/evidence/signature-enforcement/production-events.txt](docs/evidence/signature-enforcement/production-events.txt) montrent le rejet effectif de pods de test non signés (`pod/sig-unsigned-probe`, `sig-unsigned-audit` : `no signatures found`) tandis que les pods signés sont planifiés et exécutés ([production-pods.txt](docs/evidence/signature-enforcement/production-pods.txt)).

---

## 10. Détection et supervision de la sécurité

### Composants versionnés dans le dépôt
1. **Métriques et alertes Prometheus ([monitoring/prometheus/](monitoring/prometheus/)) :**
   - [servicemonitor-microservices.yaml](monitoring/prometheus/servicemonitor-microservices.yaml) : collecte `/metrics` toutes les `15s` dans `devsecops-prod` pour les services labellisés `monitored: "true"`.
   - [alert-rules.yaml](monitoring/prometheus/alert-rules.yaml) : définit trois règles d'alerte : `HighAuthFailureRate` (> 0.5 req/s HTTP 401 sur `/auth/token` pendant 2 min), `PodCrashLooping` et `ServiceDown`.
2. **Détection runtime Falco ([falco/custom-rules.yaml](falco/custom-rules.yaml)) :**
   4 règles personnalisées destinées au ConfigMap `falco-rules` :

| Règle Falco | Niveau | Description & Comportement détecté | Réponse attendue |
|---|---|---|---|
| `Shell Spawned in Container` | `CRITICAL` | Ouverture d'un shell (`shell_binaries`) dans un conteneur hors parents autorisés | Alerte critique d'intrusion (`mitre_execution`) |
| `Read Sensitive File in Container` | `WARNING` | Lecture de `/etc/passwd`, `/etc/shadow` ou `/etc/sudoers` dans un conteneur | Alerte d'accès à un fichier sensible |
| `Unexpected Outbound Network Connection` | `WARNING` | Connexion sortante dans `devsecops-prod` vers un port hors `(80, 443, 8080, 8443, 5432, 6379)` | Alerte de mouvement latéral ou exfiltration |
| `Write to /tmp in Container` | `WARNING` | Écriture dans `/tmp` dans `devsecops-prod` par un processus autre que `python3`, `python`, `uvicorn` | Alerte d'altération du système de fichiers |

3. **Centralisation des vulnérabilités DefectDojo ([monitoring/defectdojo/](monitoring/defectdojo/)) :**
   Scripts d'import des rapports (`import-reports.sh`, `export-trivy-operator.sh`, `daily-sync.sh`) vers une instance DefectDojo externe (configurée via `.dd-config` non versionné).

### Clarification concernant Wazuh et n8n
> **Note de traçabilité :** Bien que mentionnés dans le périmètre cible d'orientation, **Wazuh** (SIEM) et **n8n** (SOAR/webhooks) **ne sont pas présents dans ce dépôt Git** (aucun manifest Helm/Kubernetes, décodeur Wazuh ou workflow n8n n'y est versionné). Le flux représenté ci-dessous distingue la chaîne effectivement présente dans le dépôt de l'intégration externe éventuelle.

```mermaid
flowchart LR
    APP["Microservices / Pods k3s"] -->|"/metrics :15s"| PROM["Prometheus (alert-rules.yaml)"]
    APP -->|"Appels système noyau"| FALCO["Falco (custom-rules.yaml)"]
    CI["Rapports CI Trivy / ZAP / Semgrep"] -->|"import-reports.sh"| DD["DefectDojo (Externe)"]
    FALCO -.->|"Événements JSON (hors dépôt)"| EXT["SIEM / SOAR externe (non versionné ici)"]
```

---

## 11. Tests et validation

| Test | Objectif | Commande ou méthode | Résultat attendu |
|---|---|---|---|
| **Tests JWT** | Vérifier rejet `alg: none`, `exp` manquant, signature altérée | `python tests/jwt/test_jwt.py` | Tous les cas passent (code 0) |
| **Tests RBAC** | Vérifier `normalize_role`, refus non-admin, rôle lu en base | `python tests/rbac/test_roles.py` | Tous les cas passent (code 0) |
| **Tests propriété** | Vérifier isolation des ressources par `owner_email` | `python tests/rbac/test_ownership.py` | Tous les cas passent (code 0) |
| **Smoke RBAC DB** | Tester migration idempotente et course entre 2 admins | `bash tests/rbac/auth-smoke.sh` | 21 contrôles OK ([preuve](docs/evidence/rbac-smoke-2026-11-15.txt)) |
| **Tests Go (`file-service`)** | Vérifier middleware JWT et `isAuthorizedRecipient` | `cd services/file-service && go test ./...` | `PASS` sur `middleware` et `handler` |
| **Build Frontend** | Vérifier compilation TypeScript et bundle Vite | `cd frontend && npm ci && npm run build` | `dist/` généré sans erreur TS |
| **Tests E2E & SSRF** | Tester flux complet d'upload et protection SSRF | `tests/e2e/upload-flow.sh`, `tests/security/test-ssrf.sh` | Code 0 contre environnement actif |
| **DAST ZAP Complet & API** | Scanner l'application et l'OpenAPI en staging | Jobs `dast-staging` et `zap-api-staging` | 0 alerte `FAIL` bloquante |

---

## 12. Audit de sécurité et démarche avant/après

Une démarche d'audit itérative (**État initial → Exploitation contrôlée → Remédiation → Preuve après correction**) est documentée dans [docs/evidence/](docs/evidence/) et [docs/incidents/](docs/incidents/).

| ID / Domaine | Vulnérabilité / Constat | Risque | Correction appliquée | Preuve dans le dépôt |
|---|---|---|---|---|
| **VULN-01** | Validation JWT Go n'exigeant pas explicitement le claim `exp` | Acceptation de jetons sans expiration | Ajout de `jwt.WithExpirationRequired()` dans `file-service` | [code-before](docs/evidence/zap-audit/before/VULN-01-jwt/code-before.txt) → [test-results](docs/evidence/zap-audit/after/VULN-01-jwt/test-results.txt) |
| **VULN-02** | Téléchargement `/download/:token` ne vérifiant pas l'identité du destinataire | Accès au document par tout utilisateur possédant le jeton | Vérification `isAuthorizedRecipient(recipientEmail, authenticatedEmail)` | [download-before](docs/evidence/zap-audit/before/VULN-02-recipient/download-before.txt) → [test-results](docs/evidence/zap-audit/after/VULN-02-recipient/test-results.txt) |
| **VULN-03** | Absence de traçabilité de vérification d'intégrité après téléchargement | Impossibilité de confirmer le contrôle SHA-256 | Endpoint `PATCH /download/:token/verify` + contrôle destinataire | [download-before](docs/evidence/zap-audit/before/VULN-03-integrity/download-before.txt) → [download.go](services/file-service/internal/handler/download.go) |
| **Trivy Image** | `CVE-2026-97054` (`HIGH`) sur Go `1.26.10` dans `file-service` | Échec bloquant du pipeline (`scan-images`) | Mise à jour vers `golang:1.26.11-alpine` | [before](docs/evidence/trivy-image-scanning/before/README.md) → [after](docs/evidence/trivy-image-scanning/after/trivy-file-service-image-report.json) (0 HIGH/CRITICAL) |
| **ZAP OpenAPI** | Scan authentifié sur staging (`http://192.168.1.150:30081`) | Détection d'en-têtes manquants ou erreurs API | Durcissement CSP & headers Gateway | [ZAP After](docs/evidence/zap/after/2026-11-19-openapi-authenticated/README.md) (`0 FAIL`, `119 PASS`) |
| **INC-001 / INC-002** | Fuite historique de JWT de test et faux positifs `curl-auth-header` | Compromission potentielle de secret ou blocage CI | Rotation `jwt-secret`, `GIT_STRATEGY: clone`, `.gitleaksignore` ciblé | [INC-001](docs/incidents/INC-001.md), [INC-002](docs/incidents/INC-002.md) |

---

## 13. Installation et configuration

### Prérequis
- **Local :** Docker Engine + Docker Compose v2, Node.js 20+, Python 3.12+, Go 1.26+.
- **Cluster :** k3s, `kubectl`, Helm `3.17+`, Kyverno installé sur le cluster.

### 1. Clonage et configuration locale (Docker Compose)
```bash
git clone <URL_DU_DEPOT>
cd devsecops-k3s-platform
```

Créer un fichier `.env` à la racine (ne jamais le commiter) avec des valeurs fictives de test :
```env
AUTH_DB_PASSWORD=<mot_de_passe_fictif_auth_db>
APP_DB_PASSWORD=<mot_de_passe_fictif_app_db>
JWT_SECRET_KEY=<chaine_aleatoire_minimum_32_caracteres>
MINIO_ROOT_USER=<utilisateur_fictif_minio>
MINIO_ROOT_PASSWORD=<mot_de_passe_fictif_minio>
```

### 2. Démarrage local des services backend et Gateway
```bash
docker compose up --build -d
curl -s http://127.0.0.1:8080/health
```

### 3. Développement et build du Frontend
```bash
cd frontend
npm ci
npm run dev      # Serveur Vite local (proxy vers http://127.0.0.1:8080)
npm run build    # Build de production dans frontend/dist/
```

### 4. Validation locale des charts Helm
```bash
helm lint helm/frontend
helm lint helm/gateway
helm template gateway helm/gateway --values helm/environments/staging.yaml
```

---

## 14. Déploiement et mise en production

Le cycle de mise en production est entièrement piloté par GitLab CI/CD avec séparation stricte entre **Staging** et **Production** :

| Aspect | Staging (`devsecops-staging`) | Production (`devsecops-prod`) |
|---|---|---|
| **Déclenchement** | Automatique après `verify-images` (branche protégée) | Manuel (`when: manual`) après succès de `zap-api-staging` |
| **Exposition Gateway** | NodePort `30081` ([staging.yaml](helm/environments/staging.yaml)) | NodePort `30080` ([values.yaml](helm/gateway/values.yaml)) |
| **Exposition MinIO** | NodePort `30900` ([values-staging.yaml](helm/minio/values-staging.yaml)) | ClusterIP interne uniquement |
| **Rate limiting Gateway** | `30000r/m` API / `3000r/m` login (pour scans ZAP) | `30r/m` API / `5r/m` login |
| **Images déployées** | Par digest SHA-256 signé Cosign | Par digest SHA-256 signé Cosign |

### Commandes de vérification sur le cluster k3s
```bash
# Vérifier les pods, services et NetworkPolicies en staging ou production
kubectl get pods,svc,networkpolicy -n devsecops-staging
kubectl get deployments -n devsecops-prod

# Vérifier les politiques Kyverno actives
kubectl get clusterpolicy

# Tester l'accès au Gateway (remplacer <NODE_IP> par l'IP du nœud k3s)
curl -i http://<NODE_IP>:30081/health
```

---

## 15. Structure du dépôt

```text
devsecops-k3s-platform/
├── .gitlab-ci.yml                  # Pipeline DevSecOps complet (9 stages)
├── .checkov.yaml                   # Règles et exclusions Checkov Helm
├── docker-compose.yml              # Orchestration locale des services
├── cosign.pub                      # Clé publique Cosign pour vérification
├── docs/
│   ├── design/rbac.md              # Spécification et limites du modèle RBAC
│   ├── evidence/                   # Preuves d'audit (ZAP, Trivy, Kyverno, RBAC)
│   ├── incidents/                  # Post-mortems INC-001 et INC-002
│   ├── runbooks/promote-admin.md   # Procédure manuelle de promotion admin SQL
│   └── security/rbac-validation.md # Validation kubectl auth can-i
├── falco/
│   └── custom-rules.yaml           # 4 règles de détection runtime Falco
├── frontend/
│   ├── Dockerfile                  # Build multi-stage Node 20 → Nginx 1.27 non-root
│   ├── nginx.conf                  # Configuration SPA statique
│   ├── package.json                # Dépendances React / TypeScript / Vite
│   └── src/                        # Pages, contextes, services API, utilitaires
├── gateway/
│   └── nginx.conf                  # Configuration Nginx Gateway (Docker Compose)
├── helm/
│   ├── app-db/ & auth-db/          # Charts PostgreSQL 15 + PVC 1Gi
│   ├── app-service/ & auth-service/# Charts microservices FastAPI
│   ├── file-service/               # Chart microservice Go
│   ├── frontend/                   # Chart Frontend SPA (ClusterIP :8080)
│   ├── gateway/                    # Chart Nginx Gateway (NodePort 30080/30081)
│   ├── minio/                      # Chart stockage objet MinIO + PVC 5Gi
│   ├── network-policies/           # Isolation réseau L3/L4 par pod
│   ├── rbac/                       # ServiceAccounts sans montage de token
│   └── environments/staging.yaml   # Surcharges Helm pour l'environnement staging
├── kyverno/                        # ClusterPolicies (Cosign, non-root, Trivy)
├── monitoring/
│   ├── defectdojo/                 # Scripts d'import de rapports vers DefectDojo
│   └── prometheus/                 # ServiceMonitor et PrometheusRule
├── services/
│   ├── auth-service/               # API FastAPI d'authentification et RBAC
│   ├── app-service/                # API FastAPI métier (/items, /admin/items)
│   └── file-service/               # API Go de transfert MinIO, partage et SHA-256
└── tests/
    ├── e2e/upload-flow.sh          # Test bout-en-bout d'upload et partage
    ├── jwt/ & rbac/                # Tests unitaires et smoke RBAC
    └── security/                   # Génération OpenAPI, hooks ZAP, SSRF
```

---

## 16. Exploitation et dépannage

| Problème | Symptôme | Cause possible | Commandes de diagnostic & Solution |
|---|---|---|---|
| **Échec pipeline (`scan-images` / `trivy-deps`)** | Job rouge avec code `1` | CVE `HIGH` ou `CRITICAL` corrigeable détectée | Consulter `trivy-*-image-report.json` ; mettre à jour l'image de base ou la dépendance |
| **Échec vérification Cosign** | `verify-images` échoue | Image non signée, clé publique incorrecte ou tag au lieu de digest | `cosign verify --key cosign.pub --insecure-ignore-tlog <IMAGE>@<DIGEST>` |
| **Refus d'admission Kyverno** | Pod bloqué à la création (`PolicyViolation`) | Image non signée, `runAsNonRoot` absent ou annotation Trivy critique | `kubectl get events -n <NS> --sort-by=.lastTimestamp` ; déployer via digest signé |
| **Pod en `CrashLoopBackOff`** | Redémarrages en boucle | Secret manquant (`JWT_SECRET_KEY` < 32 car.), DB injoignable, FS read-only | `kubectl logs -n <NS> deploy/<APP> --previous` et `kubectl describe pod` |
| **Communication inter-services bloquée** | Timeout `502`/`504` depuis Gateway | `NetworkPolicy` manquante sur un port ou label de pod différent | Vérifier `helm/network-policies/templates/` et `kubectl get netpol -n <NS>` |
| **Échec authentification JWT** | HTTP `401 Invalid token` | Jeton expiré (> 15 min) ou `jwt-secret` différent entre services | Vérifier l'alignement du secret `jwt-secret` sur `auth-service`, `app-service`, `file-service` |
| **Échec stockage MinIO** | Erreur `PUT` navigateur ou `503` sur `/files/initiate` | `MINIO_PUBLIC_ENDPOINT` mal configuré ou CORS absent | Vérifier `file-service-secret` et le service `minio-public` (`30900`) en staging |
| **Absence d'alertes Falco/Prometheus** | Aucune alerte visible | `ServiceMonitor` sans label `release: kube-prometheus-stack` ou Falco non déployé | `kubectl get servicemonitor,prometheusrule -n monitoring` |

---

## 17. Résultats et apports du projet

- **Automatisation CI/CD complète :** chaîne de 9 stages couvrant tests unitaires, Gitleaks, Semgrep, Bandit, Trivy (dépendances et images), Checkov, BuildKit rootless, Cosign, déploiement k3s et double scan ZAP (complet + OpenAPI).
- **Chaîne d'approvisionnement vérifiée :** déploiement exclusif par digest SHA-256 signé avec validation Kyverno prouvée sur le cluster ([docs/evidence/signature-enforcement/](docs/evidence/signature-enforcement/)).
- **Remédiations prouvées :** résolution de `VULN-01` (JWT sans `exp`), `VULN-02` (contrôle destinataire), `VULN-03` (traçabilité SHA-256) et `CVE-2026-97054` (`0` vulnérabilité `HIGH`/`CRITICAL` sur `file-service` après mise à jour Go `1.26.11`).
- **Durcissement Kubernetes avancé :** exécution non-root, systèmes de fichiers en lecture seule, `automountServiceAccountToken: false` et isolation réseau complète par `NetworkPolicy`.

---

## 18. Limites et perspectives

### Limites identifiées
1. **Révocation stateless des JWT :** `app-service` et `file-service` ne consultent pas `auth-service` ; un jeton reste valide jusqu'à 15 minutes après désactivation d'un compte ([docs/design/rbac.md](docs/design/rbac.md)).
2. **Clé symétrique partagée (`HS256`) :** tout service détenant `JWT_SECRET_KEY` peut techniquement signer un jeton ; une migration vers `RS256` (clé privée uniquement sur `auth-service`) renforcerait le cloisonnement.
3. **ServiceAccount par défaut :** `gateway`, `auth-db` et `app-db` utilisent encore le `ServiceAccount` `default` dans le namespace ([docs/security/rbac-validation.md](docs/security/rbac-validation.md)).
4. **Supervision SIEM/SOAR externe :** les règles Falco et scripts DefectDojo sont présents, mais la corrélation SIEM (Wazuh) et l'automatisation SOAR (n8n) ne sont pas intégrées dans ce dépôt.
5. **TLS externe :** le Gateway écoute en HTTP (`NodePort` 30080/30081) ; la terminaison TLS via Ingress/cert-manager reste à ajouter pour une exposition Internet publique.

### Perspectives d'évolution
- Passage des signatures JWT de `HS256` à `RS256`/`EdDSA` avec rotation automatisée.
- Ajout d'un contrôleur Ingress avec TLS (`cert-manager` / Let's Encrypt).
- Intégration complète des alertes Falco et Prometheus vers un SIEM (Wazuh) et des playbooks de remédiation automatisés (n8n).
- Vérification d'e-mail à l'inscription et chiffrement applicatif de bout en bout des fichiers avant envoi vers MinIO.

---

## 19. Conclusion

**DocVault** démontre qu'il est possible de concilier une architecture microservices polyglotte moderne (React, FastAPI, Go, PostgreSQL, MinIO) avec un niveau élevé d'exigence **DevSecOps** sur un cluster léger **Kubernetes k3s**.

En combinant des contrôles préventifs dans GitLab CI/CD (*Shift-Left*), une chaîne d'approvisionnement cryptographiquement vérifiée (BuildKit, Trivy, Cosign, Kyverno), un cloisonnement réseau strict (`NetworkPolicy`, Gateway unique) et une démarche d'audit documentée avant/après, la plateforme fournit une base reproductible, vérifiable et adaptée aux exigences d'un environnement de production sécurisé.
