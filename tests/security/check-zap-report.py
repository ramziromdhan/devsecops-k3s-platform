#!/usr/bin/env python3
"""Bloque le pipeline si le rapport ZAP contient des alertes HIGH fiables ou CRITICAL."""

import json
import sys
from pathlib import Path


def main():
    if len(sys.argv) != 2:
        print("Usage: check-zap-report.py <report.json>")
        return 2

    report_path = Path(sys.argv[1])

    try:
        with report_path.open(encoding="utf-8") as report_file:
            data = json.load(report_file)

        sites = data.get("site")
        if not isinstance(sites, list) or not sites:
            raise ValueError("Aucun site dans le rapport ZAP")

        blocking_alerts = []

        for site in sites:
            if not isinstance(site, dict):
                raise ValueError("Structure de site invalide dans le rapport ZAP")

            alerts = site.get("alerts", [])
            if not isinstance(alerts, list):
                raise ValueError("Structure des alertes invalide dans le rapport ZAP")

            for alert in alerts:
                if not isinstance(alert, dict):
                    raise ValueError("Structure d'une alerte ZAP invalide")

                try:
                    risk = int(alert.get("riskcode", 0))
                    confidence = int(alert.get("confidence", 0))
                except (TypeError, ValueError) as error:
                    raise ValueError("Risque ou confiance invalide dans une alerte ZAP") from error

                # Critical : toujours bloquant.
                # High : bloquant uniquement avec une confiance High ou Confirmed.
                if risk >= 4 or (risk == 3 and confidence not in (1, 2)):
                    blocking_alerts.append({
                        "name": alert.get("name", "Alerte inconnue"),
                        "risk": alert.get("riskdesc", str(risk)),
                        "confidence": alert.get("confidence", "?"),
                        "count": alert.get("count", "?"),
                    })

    except (OSError, json.JSONDecodeError, ValueError, TypeError) as error:
        print(f"ERREUR : rapport ZAP invalide : {error}")
        return 2

    if blocking_alerts:
        print("ECHEC : alertes HIGH fiables ou CRITICAL détectées :")

        for alert in blocking_alerts:
            print(
                f"- {alert['risk']} | {alert['name']} "
                f"| confiance : {alert['confidence']} "
                f"| occurrences : {alert['count']}"
            )

        return 1

    print("OK : aucune alerte HIGH fiable ou CRITICAL.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
