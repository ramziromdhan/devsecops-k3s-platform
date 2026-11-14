package storage

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/url"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/config"
)

type MinioClient struct {
	client       *minio.Client
	publicClient *minio.Client
	bucket       string
}

func NewMinioClient(cfg *config.Config) (*MinioClient, error) {
	creds := credentials.NewStaticV4(
		cfg.MinioAccessKey,
		cfg.MinioSecretKey,
		"",
	)

	// Client interne : toutes les opérations de stockage.
	client, err := minio.New(cfg.MinioEndpoint, &minio.Options{
		Creds:  creds,
		Secure: cfg.MinioUseSSL,
	})
	if err != nil {
		return nil, fmt.Errorf("minio init: %w", err)
	}

	// Vérifier ou créer le bucket.
	ctx := context.Background()

	exists, err := client.BucketExists(ctx, cfg.MinioBucket)
	if err != nil {
		return nil, fmt.Errorf("bucket check: %w", err)
	}

	if !exists {
		if err := client.MakeBucket(ctx, cfg.MinioBucket, minio.MakeBucketOptions{
			Region: "us-east-1",
		}); err != nil {
			return nil, fmt.Errorf("bucket create: %w", err)
		}
	}

	m := &MinioClient{
		client: client,
		bucket: cfg.MinioBucket,
	}

	// Client public : uniquement pour générer les URL pré-signées.
	if cfg.MinioPublicEndpoint != "" {
		publicURL, err := url.Parse(cfg.MinioPublicEndpoint)
		if err != nil {
			return nil, fmt.Errorf("invalid MinIO public endpoint: %w", err)
		}

		if (publicURL.Scheme != "http" && publicURL.Scheme != "https") ||
			publicURL.Host == "" ||
			(publicURL.Path != "" && publicURL.Path != "/") ||
			publicURL.RawQuery != "" ||
			publicURL.Fragment != "" ||
			publicURL.User != nil {
			return nil, fmt.Errorf("invalid MinIO public endpoint format")
		}

		publicClient, err := minio.New(publicURL.Host, &minio.Options{
			Creds:        creds,
			Secure:       publicURL.Scheme == "https",
			Region:       "us-east-1",
			BucketLookup: minio.BucketLookupPath,
		})
		if err != nil {
			return nil, fmt.Errorf("public MinIO client init: %w", err)
		}

		m.publicClient = publicClient
	}

	return m, nil
}

// PresignedPutURLPublic génère une URL pré-signée pour un upload direct.
// signingClient retourne le client correspondant à l'adresse
// utilisée par le navigateur pour accéder à MinIO.
func (m *MinioClient) signingClient() *minio.Client {
	if m.publicClient != nil {
		return m.publicClient
	}
	return m.client
}

// PresignedPutURLPublic génère une URL pré-signée pour un upload direct.
func (m *MinioClient) PresignedPutURLPublic(
	ctx context.Context,
	objectKey string,
	ttl time.Duration,
) (string, error) {
	u, err := m.signingClient().PresignedPutObject(
		ctx, m.bucket, objectKey, ttl,
	)
	if err != nil {
		return "", fmt.Errorf("presign put: %w", err)
	}

	return u.String(), nil
}

// PresignedGetURL génère une URL pré-signée pour download.
func (m *MinioClient) PresignedGetURL(
	ctx context.Context,
	objectKey string,
	ttl time.Duration,
) (string, error) {
	u, err := m.signingClient().PresignedGetObject(
		ctx,
		m.bucket,
		objectKey,
		ttl,
		nil,
	)
	if err != nil {
		return "", fmt.Errorf("presign get: %w", err)
	}

	return u.String(), nil
}

// ComputeSHA256 calcule le hash SHA256 d'un objet stocké dans MinIO.
func (m *MinioClient) ComputeSHA256(
	ctx context.Context,
	objectKey string,
) (string, error) {
	obj, err := m.client.GetObject(
		ctx,
		m.bucket,
		objectKey,
		minio.GetObjectOptions{},
	)
	if err != nil {
		return "", fmt.Errorf("get object: %w", err)
	}
	defer obj.Close()

	h := sha256.New()

	if _, err := io.Copy(h, obj); err != nil {
		return "", fmt.Errorf("hash compute: %w", err)
	}

	return fmt.Sprintf("%x", h.Sum(nil)), nil
}
