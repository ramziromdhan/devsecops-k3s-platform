"""Tests unitaires RBAC, sans base de données. À lancer depuis la racine du dépôt."""
import importlib.util, os, sys, time
import jwt
from fastapi import HTTPException
from starlette.requests import Request

os.environ["DATABASE_URL"] = "postgresql://x:y@h/d"
SECRET = os.urandom(32).hex()          # secret de test, généré à chaque exécution
os.environ["JWT_SECRET_KEY"] = SECRET

def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec); sys.modules[name] = mod
    spec.loader.exec_module(mod); return mod

auth = load("auth_main", "services/auth-service/app/main.py")
appsvc = load("app_main", "services/app-service/app/main.py")

failures = []
def check(name, ok):
    print(("OK   " if ok else "ÉCHEC"), name)
    if not ok: failures.append(name)

now = int(time.time())
def base(**extra):
    d = {"sub": "a@b.c", "exp": now + 60}; d.update(extra); return d
def mk(payload, key=SECRET, alg="HS256"): return jwt.encode(payload, key, algorithm=alg)
def request():
    return Request({"type": "http", "method": "GET", "path": "/admin/items", "query_string": b"",
                    "headers": [], "scheme": "http", "server": ("test", 80)})

def admin_status(token):
    try:
        appsvc.require_admin(request(), appsvc.get_current_claims(token)); return 200
    except HTTPException as e:
        return e.status_code

# 1) contrôle POSITIF d'abord
good = mk(base(role="admin"))
check("admin : accès à la route d'administration", admin_status(good) == 200)
if failures:
    print("ARRÊT : le jeton admin est refusé, les tests négatifs ne sont pas interprétables"); sys.exit(1)

# 2) contrôles négatifs
check("rôle user refusé (403)", admin_status(mk(base(role="user"))) == 403)
check("rôle absent traité comme user (403)", admin_status(mk(base())) == 403)
for bad in ("superadmin", "ADMIN", "admin ", " admin", "", ["admin"], True, 1, None):
    check(f"rôle invalide {bad!r} refusé (403)", admin_status(mk(base(role=bad))) == 403)
check("autre secret refusé (401)", admin_status(mk(base(role="admin"), key="x" * 40)) == 401)
check("algorithme none refusé (401)", admin_status(mk(base(role="admin"), key=None, alg="none")) == 401)
check("jeton expiré refusé (401)", admin_status(mk({"sub": "a@b.c", "role": "admin", "exp": now - 60})) == 401)
check("sans exp refusé (401)", admin_status(mk({"sub": "a@b.c", "role": "admin"})) == 401)
check("sans sub refusé (401)", admin_status(mk({"role": "admin", "exp": now + 60})) == 401)
check("sub non textuel refusé (401)", admin_status(mk(base(sub=123, role="admin"))) == 401)
check("jeton altéré refusé (401)", admin_status(good[:-4] + "AAAA") == 401)

# 3) compatibilité et normalisation
check("ancien jeton sans rôle accepté pour /items", appsvc.get_current_user_email(mk(base())) == "a@b.c")
for mod, label in ((auth, "auth-service"), (appsvc, "app-service")):
    check(f"{label} : 'admin' reste admin", mod.normalize_role("admin") == "admin")
    check(f"{label} : valeurs invalides = user",
          all(mod.normalize_role(v) == "user" for v in ("ADMIN", "admin ", None, 1, True, ["admin"], "root")))

# 4) la route d'administration liste tous les propriétaires (base simulée)
class Q:
    def __init__(self, rows): self.rows = rows
    def order_by(self, *a): return self
    def offset(self, n): return self
    def limit(self, n): return self
    def all(self): return self.rows
class FakeDB:
    def query(self, *a):
        return Q([appsvc.Item(id=1, title="t", description="d", owner_email="o@x.y", created_at=None)])
out = appsvc.admin_list_items(request(), 50, 0, {"email": "a@b.c", "role": "admin"}, FakeDB())
check("route admin : liste les éléments de tous les propriétaires", bool(out) and out[0]["owner_email"] == "o@x.y")

sys.exit(1 if failures else 0)
