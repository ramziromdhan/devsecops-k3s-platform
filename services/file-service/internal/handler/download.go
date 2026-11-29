package handler

import (
	"database/sql"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// isAuthorizedRecipient verifies that the authenticated user
// matches the registered share recipient.
func isAuthorizedRecipient(recipientEmail sql.NullString, authenticatedEmail string) bool {
	if !recipientEmail.Valid {
		return false
	}

	recipient := strings.TrimSpace(recipientEmail.String)
	authenticated := strings.TrimSpace(authenticatedEmail)

	if recipient == "" || authenticated == "" {
		return false
	}

	return strings.EqualFold(recipient, authenticated)
}

func (h *Handler) DownloadFile(c *gin.Context) {
	token := c.Param("token")

	// Retrieve the authenticated user's identity from the JWT.
	authenticatedEmail := strings.TrimSpace(c.GetString("email"))

	// Validate the share link and retrieve its recipient.
	var fileID, storageKey, sha256Hash string
	var recipientEmail sql.NullString
	var downloadCount, maxDownloads int

	err := h.db.QueryRowContext(c.Request.Context(), `
	SELECT f.id, f.storage_key, f.sha256_hash,
	       sl.recipient_email,
	       sl.download_count, sl.max_downloads
	FROM share_links sl
	JOIN files f ON f.id = sl.file_id
	WHERE sl.token = $1
	  AND sl.expires_at > NOW()
	  AND sl.is_revoked = false
	  AND f.status = 'ready'`,
		token,
	).Scan(
		&fileID,
		&storageKey,
		&sha256Hash,
		&recipientEmail,
		&downloadCount,
		&maxDownloads,
	)

	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "Invalid or expired link",
		})
		return
	}

	// Reject any share without a valid recipient.
	if !isAuthorizedRecipient(recipientEmail, authenticatedEmail) {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Access denied: recipient not authorized",
		})
		return
	}

	if downloadCount >= maxDownloads {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Download limit reached",
		})
		return
	}

	// Generate the pre-signed URL only after authorization succeeds.
	downloadURL, err := h.minio.PresignedGetURL(
		c.Request.Context(), storageKey, 5*time.Minute,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to generate download URL",
		})
		return
	}

	// Increment the download counter and log the access.
	h.db.ExecContext(c.Request.Context(), `
	UPDATE share_links
	SET download_count = download_count + 1
	WHERE token = $1`, token)

	h.db.ExecContext(c.Request.Context(), `
	INSERT INTO download_logs
	    (share_link_id, ip_address, user_agent, integrity_verified)
	SELECT id, $2, $3, false FROM share_links WHERE token = $1`,
		token,
		c.ClientIP(),
		c.GetHeader("User-Agent"),
	)

	c.JSON(http.StatusOK, gin.H{
		"download_url": downloadURL,
		"sha256_hash":  sha256Hash,
		"expires_in":   "300s",
		"message":      "Verify SHA256 after download and call PATCH /download/:token/verify",
	})
}

func (h *Handler) VerifyIntegrity(c *gin.Context) {
	token := c.Param("token")

	// Validate the JSON payload format.
	var body struct {
		IntegrityVerified *bool `json:"integrity_verified"`
	}

	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid JSON body",
		})
		return
	}

	if body.IntegrityVerified == nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "integrity_verified is required",
		})
		return
	}

	// Retrieve the user identity from the JWT.
	authenticatedEmail := strings.TrimSpace(c.GetString("email"))

	if authenticatedEmail == "" {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "Authenticated email missing",
		})
		return
	}

	// Verify that the share link exists and is still valid.
	var recipientEmail sql.NullString

	err := h.db.QueryRowContext(c.Request.Context(), `
        SELECT recipient_email
        FROM share_links
        WHERE token = $1
          AND expires_at > NOW()
          AND is_revoked = false
    `, token).Scan(&recipientEmail)

	if err != nil {
		if err == sql.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{
				"error": "Invalid or expired link",
			})
			return
		}

		log.Printf("[ERROR] VerifyIntegrity share lookup failed: %v", err)

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Database error",
		})
		return
	}

	// Only the authorized recipient may submit the verification result.
	if !isAuthorizedRecipient(recipientEmail, authenticatedEmail) {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Access denied: recipient not authorized",
		})
		return
	}

	// Update the latest download log associated with this share link.
	// The CTE allows ORDER BY and LIMIT to be used correctly.
	result, err := h.db.ExecContext(c.Request.Context(), `
        WITH latest_download AS (
            SELECT dl.id
            FROM download_logs dl
            JOIN share_links sl ON sl.id = dl.share_link_id
            WHERE sl.token = $1
              AND sl.expires_at > NOW()
              AND sl.is_revoked = false
              AND LOWER(BTRIM(sl.recipient_email)) = LOWER(BTRIM($3))
            ORDER BY dl.downloaded_at DESC, dl.id DESC
            LIMIT 1
        )
        UPDATE download_logs dl
        SET integrity_verified = $2
        FROM latest_download ld
        WHERE dl.id = ld.id
    `, token, *body.IntegrityVerified, authenticatedEmail)

	if err != nil {
		log.Printf("[ERROR] VerifyIntegrity update failed: %v", err)

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to record integrity verification",
		})
		return
	}

	affected, err := result.RowsAffected()
	if err != nil {
		log.Printf("[ERROR] VerifyIntegrity RowsAffected failed: %v", err)

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to confirm integrity verification",
		})
		return
	}

	if affected == 0 {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "No download record found for this share",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"verified": *body.IntegrityVerified,
		"message":  "Integrity verification recorded",
	})
}
