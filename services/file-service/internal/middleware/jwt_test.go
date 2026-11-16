package middleware

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

const testSecret = "test-secret-for-jwt-validation"

func generateTestToken(t *testing.T, claims jwt.MapClaims) string {
	t.Helper()

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signedToken, err := token.SignedString([]byte(testSecret))
	if err != nil {
		t.Fatalf("Impossible de générer le JWT : %v", err)
	}

	return signedToken
}

func executeJWTRequest(token string) int {
	gin.SetMode(gin.TestMode)

	router := gin.New()
	router.Use(JWTAuth(testSecret))
	router.GET("/protected", func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodGet, "/protected", nil)

	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}

	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, req)

	return recorder.Code
}

func TestJWTAuth(t *testing.T) {
	tests := []struct {
		name           string
		claims         jwt.MapClaims
		noToken        bool
		tamper         bool
		expectedStatus int
	}{
		{
			name: "JWT valide avec expiration",
			claims: jwt.MapClaims{
				"sub": "recipient@example.com",
				"exp": time.Now().Add(time.Hour).Unix(),
			},
			expectedStatus: http.StatusNoContent,
		},
		{
			name: "JWT sans expiration",
			claims: jwt.MapClaims{
				"sub": "recipient@example.com",
			},
			expectedStatus: http.StatusUnauthorized,
		},
		{
			name: "JWT expiré",
			claims: jwt.MapClaims{
				"sub": "recipient@example.com",
				"exp": time.Now().Add(-time.Hour).Unix(),
			},
			expectedStatus: http.StatusUnauthorized,
		},
		{
			name: "JWT avec signature altérée",
			claims: jwt.MapClaims{
				"sub": "recipient@example.com",
				"exp": time.Now().Add(time.Hour).Unix(),
			},
			tamper:         true,
			expectedStatus: http.StatusUnauthorized,
		},
		{
			name:           "Absence de token",
			noToken:        true,
			expectedStatus: http.StatusUnauthorized,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			token := ""

			if !tt.noToken {
				token = generateTestToken(t, tt.claims)
			}

			if tt.tamper {
				parts := strings.Split(token, ".")
				if len(parts) != 3 {
					t.Fatal("Format JWT inattendu")
				}

				last := parts[2][len(parts[2])-1:]
				if last == "A" {
					parts[2] = parts[2][:len(parts[2])-1] + "B"
				} else {
					parts[2] = parts[2][:len(parts[2])-1] + "A"
				}
				token = strings.Join(parts, ".")
			}

			status := executeJWTRequest(token)

			if status != tt.expectedStatus {
				t.Errorf("Statut reçu : %d ; attendu : %d",
					status, tt.expectedStatus)
			}
		})
	}
}
