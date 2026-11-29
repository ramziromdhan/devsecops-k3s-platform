package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sort"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"

	"gitlab.com/ramzy.romdhan/devsecops-k3s-platform/services/file-service/internal/middleware"
)

type mockActivityStore struct {
	events []ActivityEvent
	err    error
}

func (m *mockActivityStore) ListActivityLogs(_ context.Context, eventType string, limit, offset int) ([]ActivityEvent, error) {
	if m.err != nil {
		return nil, m.err
	}

	filtered := make([]ActivityEvent, 0, len(m.events))
	for _, ev := range m.events {
		if eventType == "" || ev.EventType == eventType {
			filtered = append(filtered, ev)
		}
	}

	// Descending chronological sort (matches ORDER BY occurred_at DESC)
	sort.Slice(filtered, func(i, j int) bool {
		return filtered[i].OccurredAt.After(filtered[j].OccurredAt)
	})

	if offset >= len(filtered) {
		return []ActivityEvent{}, nil
	}
	end := offset + limit
	if end > len(filtered) {
		end = len(filtered)
	}
	return filtered[offset:end], nil
}

func signTestJWT(t *testing.T, secret, email, role string) string {
	t.Helper()
	claims := jwt.MapClaims{
		"sub": email,
		"exp": time.Now().Add(15 * time.Minute).Unix(),
	}
	if role != "" {
		claims["role"] = role
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := tok.SignedString([]byte(secret))
	if err != nil {
		t.Fatalf("failed to sign test JWT: %v", err)
	}
	return signed
}

func setupActivityRouter(secret string, store activityStore) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	h := &Handler{}
	admin := r.Group("/admin", middleware.JWTAuth(secret), middleware.RequireAdmin())
	admin.GET("/activity-logs", func(c *gin.Context) {
		h.getActivityLogsWithStore(c, store)
	})
	return r
}

func TestGetActivityLogsAuthorizationAndData(t *testing.T) {
	const secret = "test-secret-key-minimum-32-characters-long"
	baseTime := time.Date(2026, 11, 28, 10, 0, 0, 0, time.UTC)

	store := &mockActivityStore{
		events: []ActivityEvent{
			{
				ID:         "11111111-1111-1111-1111-111111111111",
				EventType:  "UPLOAD",
				FileName:   "rapport-audit.pdf",
				Actor:      "alice@docvault.local",
				OccurredAt: baseTime,
			},
			{
				ID:         "22222222-2222-2222-2222-222222222222",
				EventType:  "SHARE",
				FileName:   "rapport-audit.pdf",
				Actor:      "alice@docvault.local",
				Recipient:  "bob@docvault.local",
				OccurredAt: baseTime.Add(5 * time.Minute),
			},
			{
				ID:         "33333333-3333-3333-3333-333333333333",
				EventType:  "DOWNLOAD",
				FileName:   "rapport-audit.pdf",
				Actor:      "bob@docvault.local",
				OccurredAt: baseTime.Add(10 * time.Minute),
			},
		},
	}

	router := setupActivityRouter(secret, store)

	t.Run("utilisateur non authentifie recoit 401", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/admin/activity-logs", nil)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401, got %d", w.Code)
		}
	})

	t.Run("utilisateur non admin recoit 403", func(t *testing.T) {
		token := signTestJWT(t, secret, "user@docvault.local", "user")
		req := httptest.NewRequest(http.MethodGet, "/admin/activity-logs", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusForbidden {
			t.Fatalf("expected 403, got %d", w.Code)
		}
	})

	t.Run("JWT sans claim role recoit 403 (fail-closed)", func(t *testing.T) {
		token := signTestJWT(t, secret, "user@docvault.local", "")
		req := httptest.NewRequest(http.MethodGet, "/admin/activity-logs", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusForbidden {
			t.Fatalf("expected 403, got %d", w.Code)
		}
	})

	t.Run("administrateur authentifie recoit les 3 types tries du plus recent au plus ancien", func(t *testing.T) {
		token := signTestJWT(t, secret, "admin@docvault.local", "admin")
		req := httptest.NewRequest(http.MethodGet, "/admin/activity-logs", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d: %s", w.Code, w.Body.String())
		}

		var resp struct {
			Events []ActivityEvent `json:"events"`
			Limit  int             `json:"limit"`
			Offset int             `json:"offset"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("invalid JSON response: %v", err)
		}

		if len(resp.Events) != 3 {
			t.Fatalf("expected 3 events, got %d", len(resp.Events))
		}
		if resp.Events[0].EventType != "DOWNLOAD" || resp.Events[1].EventType != "SHARE" || resp.Events[2].EventType != "UPLOAD" {
			t.Fatalf("unexpected chronological order: %+v", resp.Events)
		}
		if resp.Events[1].Recipient != "bob@docvault.local" {
			t.Fatalf("expected recipient on SHARE, got %q", resp.Events[1].Recipient)
		}
	})

	t.Run("donnees absentes retournent un tableau vide et gerent les champs vides", func(t *testing.T) {
		emptyRouter := setupActivityRouter(secret, &mockActivityStore{
			events: []ActivityEvent{
				{
					ID:         "44444444-4444-4444-4444-444444444444",
					EventType:  "DOWNLOAD",
					FileName:   "archive.zip",
					Actor:      "", // Missing identity is not fabricated
					OccurredAt: baseTime,
				},
			},
		})
		token := signTestJWT(t, secret, "admin@docvault.local", "admin")

		// Filter on a type with no matching results
		req := httptest.NewRequest(http.MethodGet, "/admin/activity-logs?event_type=UPLOAD", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		emptyRouter.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", w.Code)
		}
		var emptyResp struct {
			Events []ActivityEvent `json:"events"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &emptyResp); err != nil {
			t.Fatalf("invalid JSON: %v", err)
		}
		if emptyResp.Events == nil || len(emptyResp.Events) != 0 {
			t.Fatalf("expected non-nil empty events slice, got %+v", emptyResp.Events)
		}

		// Verify that a missing actor remains empty
		req2 := httptest.NewRequest(http.MethodGet, "/admin/activity-logs", nil)
		req2.Header.Set("Authorization", "Bearer "+token)
		w2 := httptest.NewRecorder()
		emptyRouter.ServeHTTP(w2, req2)

		var oneResp struct {
			Events []ActivityEvent `json:"events"`
		}
		if err := json.Unmarshal(w2.Body.Bytes(), &oneResp); err != nil {
			t.Fatalf("invalid JSON: %v", err)
		}
		if len(oneResp.Events) != 1 || oneResp.Events[0].Actor != "" {
			t.Fatalf("expected empty actor when missing, got %+v", oneResp.Events)
		}
	})
}
