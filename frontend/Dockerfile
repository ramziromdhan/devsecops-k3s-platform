# frontend/Dockerfile
# Multi-stage build: Node.js (build) -> Nginx Alpine (serve)
# Non-root user, read-only root filesystem.
# No secrets in the image.

# ============================================================
# STAGE 1: React / Vite Build
# ============================================================
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependency files first (layer cache)
COPY package.json package-lock.json ./

# Install dependencies (production + dev required for build)
RUN npm ci --ignore-scripts

# Copy remaining source code
COPY . .

# Build the React application
# Empty VITE_API_BASE_URL -> API calls are relative to the same origin
# (Nginx Gateway routes /auth/*, /files/*, etc. to backend services)
RUN VITE_API_BASE_URL="" npm run build

# ============================================================
# STAGE 2: Nginx Static File Server
# ============================================================
FROM nginx:alpine AS final

# Apply available Alpine security updates
RUN apk upgrade --no-cache

# Remove default Nginx configuration
RUN rm -f /etc/nginx/conf.d/default.conf

# Copy SPA configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy built static assets
COPY --from=builder /app/dist /usr/share/nginx/html

# Prepare directories required by Nginx (read-only filesystem)
# Nginx writes to /var/cache/nginx and /var/run during normal operation.
# These paths are mounted as emptyDir by Kubernetes.
RUN mkdir -p /var/cache/nginx /var/run \
    && chown -R 101:101 /var/cache/nginx /var/run /usr/share/nginx/html \
    && chmod -R 755 /usr/share/nginx/html

# Run as non-root nginx user (uid 101)
USER 101

# Internal container port
EXPOSE 8080

# Healthcheck (optional, K8s probes perform the same check)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://localhost:8080/health || exit 1
