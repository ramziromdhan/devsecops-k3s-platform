"""Tests d'isolation des propriétaires avec une base SQLite temporaire."""

import importlib.util
import os
import sys
import secrets

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from starlette.requests import Request

# Configuration de test uniquement : aucune connexion à PostgreSQL.
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["JWT_SECRET_KEY"] = secrets.token_hex(32)

spec = importlib.util.spec_from_file_location(
    "app_ownership_test",
    "services/app-service/app/main.py"
)
appsvc = importlib.util.module_from_spec(spec)
sys.modules["app_ownership_test"] = appsvc
spec.loader.exec_module(appsvc)

engine = create_engine(
    "sqlite:///:memory:",
    connect_args={"check_same_thread": False}
)

appsvc.Base.metadata.create_all(bind=engine)

TestingSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

db = TestingSessionLocal()
failures = []


def check(description, condition):
    if condition:
        print("OK   ", description)
    else:
        print("ÉCHEC", description)
        failures.append(description)


def admin_request():
    return Request({
        "type": "http",
        "method": "GET",
        "path": "/admin/items",
        "query_string": b"",
        "headers": [],
        "scheme": "http",
        "server": ("test", 80)
    })


try:
    # Alice crée un élément.
    alice_item = appsvc.create_item(
        appsvc.ItemCreate(
            title="Element Alice",
            description="Element privé Alice"
        ),
        db,
        "alice@example.test"
    )

    check(
        "Alice crée un élément",
        alice_item.id is not None
    )

    check(
        "Le propriétaire enregistré est Alice",
        alice_item.owner_email == "alice@example.test"
    )

    # Bob crée également un élément.
    bob_item = appsvc.create_item(
        appsvc.ItemCreate(
            title="Element Bob",
            description="Element privé Bob"
        ),
        db,
        "bob@example.test"
    )

    check(
        "Bob crée son propre élément",
        bob_item.id is not None
        and bob_item.owner_email == "bob@example.test"
    )

    # Vérification de la visibilité.
    alice_items = appsvc.list_items(db, "alice@example.test")
    bob_items = appsvc.list_items(db, "bob@example.test")

    check(
        "Alice voit son élément",
        any(item.id == alice_item.id for item in alice_items)
    )

    check(
        "Alice ne voit pas l'élément de Bob",
        all(item.id != bob_item.id for item in alice_items)
    )

    check(
        "Bob voit son élément",
        any(item.id == bob_item.id for item in bob_items)
    )

    check(
        "Bob ne voit pas l'élément d'Alice",
        all(item.id != alice_item.id for item in bob_items)
    )

    # Bob tente de supprimer l'élément d'Alice.
    try:
        appsvc.delete_item(
            alice_item.id,
            db,
            "bob@example.test"
        )
        bob_delete_status = 200
    except HTTPException as exc:
        bob_delete_status = exc.status_code

    check(
        "Bob ne peut pas supprimer l'élément d'Alice (404)",
        bob_delete_status == 404
    )

    # Vérifier que l'élément d'Alice existe toujours.
    db.expire_all()
    alice_still_exists = (
        db.query(appsvc.Item)
        .filter(appsvc.Item.id == alice_item.id)
        .first()
    )

    check(
        "L'élément d'Alice est toujours présent après le refus",
        alice_still_exists is not None
    )
    
    # L'administrateur peut consulter les éléments de tous les propriétaires.
    admin_items = appsvc.admin_list_items(
        admin_request(),
        50,
        0,
        {"email": "admin@example.test", "role": "admin"},
        db
    )
    
    check(
        "L'administrateur voit les éléments des différents propriétaires",
        any(item["owner_email"] == "bob@example.test" for item in admin_items)
        and all(item["owner_email"] != "alice@example.test" for item in admin_items)
    )

    # Alice peut supprimer son propre élément.
    try:
        appsvc.delete_item(
            alice_item.id,
            db,
            "alice@example.test"
        )
        alice_delete_status = 200
    except HTTPException as exc:
        alice_delete_status = exc.status_code

    check(
        "Alice peut supprimer son propre élément",
        alice_delete_status == 200
    )


finally:
    db.close()
    engine.dispose()


print()
total = 11

if failures:
    print(f"RESULTAT : {len(failures)} test(s) en échec sur {total}.")
    sys.exit(1)

print(f"RESULTAT : les {total} tests Ownership sont réussis.")
