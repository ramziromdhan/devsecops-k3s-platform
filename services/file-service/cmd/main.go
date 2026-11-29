package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"log"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/prometheus/client_golang/prometheus/promhttp"

	_ "github.com/lib/pq"

	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/config"
	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/internal/handler"
	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/internal/middleware"
	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/internal/storage"
	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/migrations"
)

func main() {
	log.SetFlags(0)

	cfg := config.Load()

	if cfg.DatabaseURL == "" {
		log.Fatal("DATABASE_URL is not configured")
	}

	// Open PostgreSQL connection.
	db, err := sql.Open("postgres", cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("Failed to open PostgreSQL connection: %v", err)
	}
	defer db.Close()

	// Verify PostgreSQL availability.
	pingCtx, cancelPing := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelPing()

	if err := db.PingContext(pingCtx); err != nil {
		log.Fatalf("PostgreSQL is unavailable: %v", err)
	}

	log.Println("PostgreSQL connection established")

	// Apply database migrations before starting HTTP routes.
	migrationCtx, cancelMigration := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancelMigration()

	if err := migrations.Up(migrationCtx, db); err != nil {
		log.Fatalf("Database migration failed: %v", err)
	}

	log.Println("Database migrations applied successfully")

	// Initialize MinIO.
	minioClient, err := storage.NewMinioClient(cfg)
	if err != nil {
		log.Fatalf("Failed to connect to MinIO: %v", err)
	}

	r := gin.New()
	r.Use(gin.Recovery())

	// JSON structured request logging.
	r.Use(func(c *gin.Context) {
		start := time.Now()

		c.Next()

		route := c.FullPath()

		if route == "" {
			return
		}

		line, err := json.Marshal(map[string]any{
			"ts":          start.UTC().Format(time.RFC3339),
			"request_id":  c.GetHeader("X-Request-ID"),
			"method":      c.Request.Method,
			"route":       route,
			"status":      c.Writer.Status(),
			"duration_ms": time.Since(start).Milliseconds(),
		})

		if err != nil {
			log.Printf("Failed to serialize request log: %v", err)
			return
		}

		log.Println(string(line))
	})

	// Security headers middleware.
	r.Use(func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "DENY")
		c.Header("X-XSS-Protection", "1; mode=block")
		c.Header("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Next()
	})

	h := handler.New(cfg, minioClient, db)

	// Health check.
	r.GET("/health", func(c *gin.Context) {
		c.JSON(200, gin.H{
			"status":  "ok",
			"service": "file-service",
		})
	})

	// Protected routes.
	auth := r.Group("/", middleware.JWTAuth(cfg.JWTSecret))
	{
		auth.POST("/files/initiate", h.InitiateUpload)
		auth.POST("/files/:id/presign-part", h.PresignPart)
		auth.POST("/files/:id/complete", h.CompleteUpload)
		auth.POST("/share", h.CreateShareLink)
		auth.GET("/download/:token", h.DownloadFile)
		auth.PATCH("/download/:token/verify", h.VerifyIntegrity)
		auth.GET("/upload", h.UploadDirect)
		auth.POST("/upload", h.UploadDirect)
	}

	// Admin routes (JWT + admin role required).
	admin := r.Group("/admin", middleware.JWTAuth(cfg.JWTSecret), middleware.RequireAdmin())
	{
		admin.GET("/activity-logs", h.GetActivityLogs)
	}

	// Prometheus metrics.
	r.GET("/metrics", gin.WrapH(promhttp.Handler()))

	port := cfg.Port
	if port == "" {
		port = "8003"
	}

	log.Printf("File Service Go starting on :%s", port)

	if err := r.Run(":" + port); err != nil {
		log.Fatal(err)
	}
}
