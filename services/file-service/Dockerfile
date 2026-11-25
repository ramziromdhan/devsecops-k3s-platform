FROM golang:1.26.11-alpine@sha256:ecb67f987aa1a57794c91d19ade7ae0209f2f0f5496aaef9e6ae85ddf92d02ab AS builder

# Si vous n'utilisez pas de modules privés, vous pouvez retirer 'git'
RUN apk add --no-cache ca-certificates

WORKDIR /build

COPY go.mod go.sum ./
RUN go mod download

COPY . .

# Ajout de -trimpath pour nettoyer les chemins de l'hôte
RUN CGO_ENABLED=0 GOOS=linux go build \
    -trimpath \
    -ldflags="-w -s" \
    -o file-service ./cmd/main.go

FROM scratch AS runtime

COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=builder /build/file-service /file-service

EXPOSE 8003

USER 1001:1001

ENTRYPOINT ["/file-service"]