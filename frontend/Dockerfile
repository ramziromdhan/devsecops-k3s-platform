# frontend/Dockerfile
# Build multi-stage : Node.js (build) → Nginx Alpine (serve)
# Utilisateur non-root, système de fichiers en lecture seule.
# Aucun secret dans l'image.

# ============================================================
# ÉTAPE 1 : Build React / Vite
# ============================================================
FROM node:20-alpine AS builder

WORKDIR /app

# Copier les fichiers de dépendances en premier (layer cache)
COPY package.json package-lock.json ./

# Installer les dépendances (production + dev nécessaires au build)
RUN npm ci --ignore-scripts

# Copier le reste du code source
COPY . .

# Construire l'application React
# VITE_API_BASE_URL vide → les appels API sont relatifs à la même origine
# (le Gateway Nginx route /auth/*, /files/*, etc. vers les backends)
RUN VITE_API_BASE_URL="" npm run build

# ============================================================
# ÉTAPE 2 : Serveur de fichiers statiques Nginx
# ============================================================
FROM nginx:alpine AS final

# Appliquer les correctifs de sécurité Alpine disponibles
RUN apk upgrade --no-cache

# Supprimer la configuration Nginx par défaut
RUN rm -f /etc/nginx/conf.d/default.conf

# Copier la configuration SPA
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copier les fichiers statiques buildés
COPY --from=builder /app/dist /usr/share/nginx/html

# Préparer les répertoires nécessaires à Nginx (filesystem read-only)
# Nginx écrit dans /var/cache/nginx et /var/run en fonctionnement normal.
# Ces chemins seront montés en emptyDir par Kubernetes.
RUN mkdir -p /var/cache/nginx /var/run \
    && chown -R 101:101 /var/cache/nginx /var/run /usr/share/nginx/html \
    && chmod -R 755 /usr/share/nginx/html

# Exécuter en tant qu'utilisateur nginx non-root (uid 101)
USER 101

# Port interne du conteneur
EXPOSE 8080

# Healthcheck (optionnel, les probes K8s font la même chose)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://localhost:8080/health || exit 1
