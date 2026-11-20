#!/usr/bin/env python3
"""Fusionne les spécifications OpenAPI des services Auth et App."""

import argparse
import copy
import importlib.util
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# Valeurs factices : aucune connexion à une vraie base n'est nécessaire.
os.environ["DATABASE_URL"] = (
    "postgresql+psycopg2://openapi:openapi@127.0.0.1:5432/openapi"
)
os.environ["JWT_SECRET_KEY"] = "openapi-generation-secret-key-32chars-minimum"

SERVICES = {
    "auth": ROOT / "services/auth-service/app/main.py",
    "app": ROOT / "services/app-service/app/main.py",
}

EXCLUDED_PATHS = {
    "/health",
    "/metrics",
    "/openapi.json",
    "/docs",
    "/redoc",
    "/docs/oauth2-redirect",
}


def load_fastapi_app(name: str, source: Path):
    if not source.is_file():
        raise FileNotFoundError(f"Application introuvable : {source}")

    spec = importlib.util.spec_from_file_location(
        f"openapi_{name}_service", source
    )
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Impossible de charger {source}")

    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)

    app = getattr(module, "app", None)
    if app is None or not hasattr(app, "openapi"):
        raise RuntimeError(f"{source} ne contient pas d'application FastAPI")

    return app


def normalize_security_schemes(components: dict):
    schemes = components.get("securitySchemes", {})

    for scheme in schemes.values():
        if scheme.get("type") != "oauth2":
            continue

        password_flow = scheme.get("flows", {}).get("password")
        if not password_flow:
            continue

        token_url = password_flow.get("tokenUrl", "")
        if token_url.rstrip("/").endswith("/auth/token"):
            password_flow["tokenUrl"] = "/auth/token"


def merge_components(target: dict, incoming: dict, service: str):
    for section, entries in incoming.items():
        destination = target.setdefault(section, {})

        for name, value in entries.items():
            if name in destination:
                if destination[name] != value:
                    raise RuntimeError(
                        f"Conflit OpenAPI dans components.{section}.{name} "
                        f"(service {service})."
                    )
            else:
                destination[name] = value


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--output",
        default="openapi.json",
        help="Chemin du fichier OpenAPI généré",
    )
    args = parser.parse_args()

    applications = {}
    for name, source in SERVICES.items():
        print(f"Chargement : {source.relative_to(ROOT)}")
        applications[name] = load_fastapi_app(name, source)

    documents = {
        name: copy.deepcopy(app.openapi())
        for name, app in applications.items()
    }

    versions = {doc.get("openapi") for doc in documents.values()}
    if len(versions) != 1:
        raise RuntimeError(f"Versions OpenAPI incompatibles : {versions}")

    merged = {
        "openapi": next(iter(versions)),
        "info": {
            "title": "DocVault API",
            "version": "1.0.0",
            "description": "Spécification fusionnée des services Auth et App.",
        },
        "paths": {},
        "components": {},
    }

    operations = 0

    for service, document in documents.items():
        components = copy.deepcopy(document.get("components", {}))
        normalize_security_schemes(components)

        merge_components(merged["components"], components, service)

        for path, path_item in document.get("paths", {}).items():
            if path in EXCLUDED_PATHS:
                continue

            if path in merged["paths"]:
                raise RuntimeError(f"Route OpenAPI en double : {path}")

            merged["paths"][path] = path_item

            operations += sum(
                1
                for method in path_item
                if method.lower() in {
                    "get", "post", "put", "patch",
                    "delete", "options", "head", "trace",
                }
            )

    if not merged["paths"]:
        raise RuntimeError("Aucune route API trouvée.")

    server_url = os.environ.get("OPENAPI_SERVER_URL", "").strip()
    if server_url:
        merged["servers"] = [{"url": server_url.rstrip("/") }]

    output = Path(args.output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(
        json.dumps(merged, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    print()
    print(f"OpenAPI généré : {output}")
    print(f"Routes : {len(merged['paths'])}")
    print(f"Opérations HTTP : {operations}")
    print(f"Schémas : {len(merged['components'].get('schemas', {}))}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERREUR : {type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)
