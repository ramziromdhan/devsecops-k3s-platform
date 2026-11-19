# Trivy Image Scan — Before remediation

Service: file-service
Scanner: Trivy 0.76.1
Finding: CVE-2026-97054
Component: Go standard library (stdlib)
Severity: HIGH
Installed version: Go 1.26.10
Fixed versions: Go 1.26.11, Go 1.27.4

Result:
- auth-service: 0 vulnerabilities
- app-service: 0 vulnerabilities
- file-service: 1 HIGH vulnerability

Pipeline result: FAILED
Reason: HIGH vulnerability detected in file-service.
