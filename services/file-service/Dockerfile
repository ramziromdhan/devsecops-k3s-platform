FROM golang:1.26.10-alpine@sha256:87c65a688975c0b1d4585d204874c45ca78354670e3a5f11368c5a492303d696 AS builder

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