#!/usr/bin/env python3
"""Bloque le pipeline si le rapport ZAP contient des alertes HIGH ou CRITICAL."""

import json
import sys
from pathlib import Path

if len(sys.argv) != 2:
    print("Usage: check-zap-report.py <report.json>")
    sys.exit(2)

report_path = Path(sys.argv[1])

try:
    with report_path.open(encoding="utf-8") as report_file:
        data = json.load(report_file)

    sites = data.get("site")
    if not isinstance(sites, list) or not sites:
        raise ValueError("Aucun site dans le rapport ZAP")

    blocking_alerts = []

    for site in sites:
        for alert in site.get("alerts", []):
            risk = int(alert.get("riskcode", 0))
            if risk >= 3:
                blocking_alerts.append({
                    "name": alert.get("name", "Alerte inconnue"),
                    "risk": alert.get("riskdesc", str(risk)),
                    "count": alert.get("count", "?"),
                })

except (OSError, json.JSONDecodeError, ValueError, TypeError) as error:
    print(f"ERREUR : rapport ZAP invalide : {error}")
    sys.exit(2)

if blocking_alerts:
    print("ECHEC : alertes HIGH ou CRITICAL détectées :")
    for alert in blocking_alerts:
        print(
            f"- {alert['risk']} | {alert['name']} "
            f"| occurrences : {alert['count']}"
        )
    sys.exit(1)

print("OK : aucune alerte HIGH ou CRITICAL.")
