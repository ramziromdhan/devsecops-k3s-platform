package handler

import (
	"context"
	"database/sql"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// ActivityEvent représente un événement d'audit réel issu des tables du file-service.
type ActivityEvent struct {
	ID         string    `json:"id"`
	EventType  string    `json:"event_type"`
	FileName   string    `json:"file_name"`
	Actor      string    `json:"actor"`
	Recipient  string    `json:"recipient,omitempty"`
	OccurredAt time.Time `json:"occurred_at"`
}

// activityStore abstrait la requête SQL pour permettre les tests unitaires sans PostgreSQL.
type activityStore interface {
	ListActivityLogs(ctx context.Context, eventType string, limit, offset int) ([]ActivityEvent, error)
}

type sqlActivityStore struct {
	db *sql.DB
}

func (s *sqlActivityStore) ListActivityLogs(ctx context.Context, eventType string, limit, offset int) ([]ActivityEvent, error) {
	query := `
	SELECT id, event_type, file_name, actor, recipient, occurred_at
	FROM (
		SELECT
			f.id::text AS id,
			'UPLOAD' AS event_type,
			f.original_name AS file_name,
			f.owner_email AS actor,
			'' AS recipient,
			COALESCE(f.uploaded_at, f.created_at) AS occurred_at
		FROM files f
		WHERE f.status = 'ready'

		UNION ALL

		SELECT
			sl.id::text AS id,
			'SHARE' AS event_type,
			f.original_name AS file_name,
			sl.created_by AS actor,
			COALESCE(sl.recipient_email, '') AS recipient,
			sl.created_at AS occurred_at
		FROM share_links sl
		JOIN files f ON f.id = sl.file_id

		UNION ALL

		SELECT
			dl.id::text AS id,
			'DOWNLOAD' AS event_type,
			f.original_name AS file_name,
			COALESCE(NULLIF(BTRIM(sl.recipient_email), ''), '') AS actor,
			'' AS recipient,
			dl.downloaded_at AS occurred_at
		FROM download_logs dl
		JOIN share_links sl ON sl.id = dl.share_link_id
		JOIN files f ON f.id = sl.file_id
	) AS events
	WHERE ($1 = '' OR event_type = $1)
	ORDER BY occurred_at DESC
	LIMIT $2 OFFSET $3`

	rows, err := s.db.QueryContext(ctx, query, eventType, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	events := make([]ActivityEvent, 0)
	for rows.Next() {
		var ev ActivityEvent
		if err := rows.Scan(
			&ev.ID,
			&ev.EventType,
			&ev.FileName,
			&ev.Actor,
			&ev.Recipient,
			&ev.OccurredAt,
		); err != nil {
			return nil, err
		}
		events = append(events, ev)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return events, nil
}

// GetActivityLogs retourne les événements UPLOAD, SHARE et DOWNLOAD triés du plus récent au plus ancien.
func (h *Handler) GetActivityLogs(c *gin.Context) {
	h.getActivityLogsWithStore(c, &sqlActivityStore{db: h.db})
}

func (h *Handler) getActivityLogsWithStore(c *gin.Context, store activityStore) {
	limit := 50
	if rawLimit := strings.TrimSpace(c.Query("limit")); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed < 1 || parsed > 200 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "limit must be between 1 and 200"})
			return
		}
		limit = parsed
	}

	offset := 0
	if rawOffset := strings.TrimSpace(c.Query("offset")); rawOffset != "" {
		parsed, err := strconv.Atoi(rawOffset)
		if err != nil || parsed < 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "offset must be >= 0"})
			return
		}
		offset = parsed
	}

	eventType := strings.ToUpper(strings.TrimSpace(c.Query("event_type")))
	if eventType != "" && eventType != "UPLOAD" && eventType != "SHARE" && eventType != "DOWNLOAD" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "event_type must be UPLOAD, SHARE, or DOWNLOAD"})
		return
	}

	events, err := store.ListActivityLogs(c.Request.Context(), eventType, limit, offset)
	if err != nil {
		log.Printf("[ERROR] GetActivityLogs query failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to retrieve activity logs"})
		return
	}

	if events == nil {
		events = make([]ActivityEvent, 0)
	}

	c.JSON(http.StatusOK, gin.H{
		"events": events,
		"limit":  limit,
		"offset": offset,
	})
}
