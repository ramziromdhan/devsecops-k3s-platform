# Preuves de scan de dépendances

Outil : trivy 0.76.1
Image : ghcr.io/aquasecurity/trivy:0.76.1@sha256:790fd66d1697395d8693d1acaa1ea702406a20f109b6fc7bac8db623eca6c06c

| Fichier | État du code | Commande |
|---|---|---|
| trivy-go-AVANT-comprehensive.json | commit <À COMPLÉTER> | fs --scanners vuln --detection-priority comprehensive --format json services/ |
| trivy-go-1.26.10-comprehensive.json | commit 48f2d80 | idem |
| trivy-go-1.26.10-precise.json | commit 48f2d80 | idem avec --detection-priority precise |

Limites : le mode comprehensive raisonne sur la borne basse des plages de versions ;
le mode precise (utilisé en CI) ne signale que les cas certains.
