package handler

import (
	"database/sql"
	"testing"
)

func TestIsAuthorizedRecipient(t *testing.T) {
	tests := []struct {
		name               string
		recipientEmail     sql.NullString
		authenticatedEmail string
		want               bool
	}{
		{
			name: "destinataire autorise",
			recipientEmail: sql.NullString{
				String: "destinataire@example.com",
				Valid:  true,
			},
			authenticatedEmail: "destinataire@example.com",
			want:               true,
		},
		{
			name: "autre utilisateur refuse",
			recipientEmail: sql.NullString{
				String: "destinataire@example.com",
				Valid:  true,
			},
			authenticatedEmail: "attaquant@example.com",
			want:               false,
		},
		{
			name: "comparaison insensible a la casse",
			recipientEmail: sql.NullString{
				String: "Destinataire@Example.com",
				Valid:  true,
			},
			authenticatedEmail: "destinataire@example.com",
			want:               true,
		},
		{
			name: "destinataire NULL refuse",
			recipientEmail: sql.NullString{
				Valid: false,
			},
			authenticatedEmail: "destinataire@example.com",
			want:               false,
		},
		{
			name: "destinataire vide refuse",
			recipientEmail: sql.NullString{
				String: "   ",
				Valid:  true,
			},
			authenticatedEmail: "destinataire@example.com",
			want:               false,
		},
		{
			name: "utilisateur sans email refuse",
			recipientEmail: sql.NullString{
				String: "destinataire@example.com",
				Valid:  true,
			},
			authenticatedEmail: "",
			want:               false,
		},
		{
			name: "espaces autour des emails ignores",
			recipientEmail: sql.NullString{
				String: " destinataire@example.com ",
				Valid:  true,
			},
			authenticatedEmail: " destinataire@example.com ",
			want:               true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := isAuthorizedRecipient(
				tt.recipientEmail,
				tt.authenticatedEmail,
			)

			if got != tt.want {
				t.Errorf("isAuthorizedRecipient() = %v, want %v", got, tt.want)
			}
		})
	}
}
