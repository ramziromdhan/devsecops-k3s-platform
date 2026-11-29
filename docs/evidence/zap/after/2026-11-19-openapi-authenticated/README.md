# ZAP API Authenticated Scan — AFTER

Date: 2026-11-19
Environment: Kubernetes staging
Target: http://192.168.1.150:30081
Scanner: OWASP ZAP
Mode: API Scan with OpenAPI import
Authentication: JWT via zap-auth-hook.py

## Coverage

- 8 distinct routes in OpenAPI
- 9 HTTP operations
- 14 imported URLs
- 56 URLs processed by ZAP

## Results

- FAIL: 0
- WARN: 2 types
- PASS: 119

### Remaining Alerts

1. Unexpected Content-Type was returned
   - 37 instances
   - Mainly HTML responses on non-existent paths,
     HTTP errors, and URLs generated during the scan.

2. Cross-Origin-Resource-Policy Header Missing or Invalid
   - 4 instances
   - GET /auth/me
   - GET /items
   - POST /auth/register
   - POST /items

### Interpretation Limitations

- HTTP 403 responses on administrator routes are consistent
  with using a standard user account.
- HTTP 429 responses indicate rate limiting.
- PASS means the corresponding ZAP rule did not detect
  an issue; it does not prove the absence of all vulnerabilities.

## Files

- report.html: human-readable report
- report.json: machine-readable results
- zap.log: scan execution log
- docvault-openapi-staging.json: OpenAPI specification used
