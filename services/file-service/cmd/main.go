package main

import (
	"encoding/json"
	"log"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/prometheus/client_golang/prometheus/promhttp"

	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/config"
	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/internal/handler"
	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/internal/middleware"
	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/internal/storage"
)

func main() {
	cfg := config.Load()

	minioClient, err := storage.NewMinioClient(cfg)
	if err != nil {
		log.Fatalf("Failed to connect to MinIO: %v", err)
	}

	log.SetFlags(0)

	r := gin.New()
	r.Use(gin.Recovery())

	// JSON structured request logging.
	// Requests without a matching route are intentionally excluded.
	r.Use(func(c *gin.Context) {
		start := time.Now()

		c.Next()

		route := c.FullPath()

		// Do not log unmatched requests.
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

	h := handler.New(cfg, minioClient)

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

	// Admin routes (JWT + rôle admin requis).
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
