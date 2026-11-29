#!/bin/bash
cd ~/Projects/devsecops-microservices
source .venv/bin/activate 2>/dev/null || true

echo "=== Daily Security Sync — $(date) ==="

# 1. Export Trivy Operator reports (live cluster).
./monitoring/defectdojo/export-trivy-operator.sh

# 2. Import CI/CD reports (latest artifacts).
./monitoring/defectdojo/import-reports.sh

echo "=== Sync complete ==="
