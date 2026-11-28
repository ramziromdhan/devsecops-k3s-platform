"""Tests de non-régression pour POST /auth/refresh.
À exécuter depuis la racine du dépôt avec les dépendances d'auth-service installées."""
import importlib.util
import os
import sys
import time

import jwt
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_URL", "postgresql://x:y@h/d")
SECRET = os.environ.get("JWT_SECRET_KEY") or os.urandom(32).hex()
os.environ["JWT_SECRET_KEY"] = SECRET

spec = importlib.util.spec_from_file_location("auth_main_refresh", "services/auth-service/app/main.py")
auth = importlib.util.module_from_spec(spec)
sys.modules["auth_main_refresh"] = auth
spec.loader.exec_module(auth)


class _FakeQuery:
    def __init__(self, user):
        self._user = user

    def filter(self, *_args, **_kwargs):
        return self

    def first(self):
        return self._user


class _FakeDB:
    def __init__(self, users_by_email):
        self._users = users_by_email

    def query(self, _model):
        # Retourne un utilisateur selon la dernière recherche ou par défaut
        return _FakeEmailFilterQuery(self._users)


class _FakeEmailFilterQuery:
    def __init__(self, users_by_email):
        self._users = users_by_email
        self._email = None

    def filter(self, expr, *_args, **_kwargs):
        if hasattr(expr, "right") and hasattr(expr.right, "value"):
            self._email = expr.right.value
        return self

    def first(self):
        if self._email is not None:
            return self._users.get(self._email)
        return next(iter(self._users.values()), None)


def run():
    failures = []

    def report(name, ok):
        print(("OK   " if ok else "ÉCHEC"), name)
        if not ok:
            failures.append(name)

    users = {
        "admin@docvault.local": auth.User(
            id=1, email="admin@docvault.local", hashed_password="x", is_active=True, role="admin"
        ),
        "user@docvault.local": auth.User(
            id=2, email="user@docvault.local", hashed_password="x", is_active=True, role="user"
        ),
        "disabled@docvault.local": auth.User(
            id=3, email="disabled@docvault.local", hashed_password="x", is_active=False, role="user"
        ),
    }

    def override_get_db():
        yield _FakeDB(users)

    auth.app.dependency_overrides[auth.get_db] = override_get_db
    client = TestClient(auth.app)

    # 1. Appel sans token -> 401
    r_no_token = client.post("/auth/refresh")
    report("appel sans token -> 401", r_no_token.status_code == 401)

    # 2. Token expiré -> 401
    expired = jwt.encode(
        {"sub": "user@docvault.local", "role": "user", "exp": int(time.time()) - 60},
        SECRET,
        algorithm="HS256",
    )
    r_expired = client.post("/auth/refresh", headers={"Authorization": f"Bearer {expired}"})
    report("token expiré -> 401", r_expired.status_code == 401)

    # 3. Token invalide -> 401
    r_invalid = client.post("/auth/refresh", headers={"Authorization": "Bearer invalid.jwt.token"})
    report("token invalide -> 401", r_invalid.status_code == 401)

    # 4. Compte désactivé -> 401
    disabled_tok = auth.create_access_token({"sub": "disabled@docvault.local", "role": "user"})
    r_disabled = client.post("/auth/refresh", headers={"Authorization": f"Bearer {disabled_tok}"})
    report("compte désactivé -> 401", r_disabled.status_code == 401)

    # 5. Token valide (admin) -> 200 + nouveau JWT + rôle conservé + expiration 15 min
    # Même si le token initial prétendait role="user", la base fait foi ("admin")
    admin_tok = auth.create_access_token({"sub": "admin@docvault.local", "role": "user"})
    before = int(time.time())
    r_valid = client.post("/auth/refresh", headers={"Authorization": f"Bearer {admin_tok}"})
    after = int(time.time())
    ok_status = r_valid.status_code == 200
    body = r_valid.json() if ok_status else {}
    new_token = body.get("access_token", "")
    report("token valide -> 200 et access_token retourné", ok_status and bool(new_token) and body.get("token_type") == "bearer")

    if new_token:
        claims = jwt.decode(new_token, SECRET, algorithms=["HS256"], options={"require": ["exp", "sub"]})
        report("nouveau JWT conserve le rôle réel en base (admin)", claims.get("role") == "admin" and claims.get("sub") == "admin@docvault.local")
        exp = claims.get("exp", 0)
        # Expiration attendue : ~15 minutes (900s) à partir de maintenant
        report("nouveau JWT expire dans ~15 minutes", (before + 895) <= exp <= (after + 905))

    auth.app.dependency_overrides.clear()
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    run()
