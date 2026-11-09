"""Tests de non-régression : démarrage des services et validation des JWT.
Sans base de données. À exécuter depuis la racine du dépôt."""
import importlib.util, os, subprocess, sys, time
import jwt

os.environ["DATABASE_URL"] = "postgresql://x:y@h/d"
SECRET = os.urandom(32).hex()          # secret de test, jamais écrit ailleurs
os.environ["JWT_SECRET_KEY"] = SECRET

AUTH, APP = "services/auth-service/app/main.py", "services/app-service/app/main.py"

def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec); sys.modules[name] = mod
    spec.loader.exec_module(mod); return mod

failures = []
def report(name, ok):
    print(("OK   " if ok else "ÉCHEC"), name)
    if not ok: failures.append(name)

# 1) échec rapide au démarrage : sans secret, ou avec un secret trop court
code = ("import importlib.util,sys;"
        "s=importlib.util.spec_from_file_location('m',sys.argv[1]);"
        "m=importlib.util.module_from_spec(s);s.loader.exec_module(m)")
for label, secret in (("sans secret", None), ("secret trop court", "court")):
    env = {k: v for k, v in os.environ.items() if k != "JWT_SECRET_KEY"}
    if secret: env["JWT_SECRET_KEY"] = secret
    for path in (AUTH, APP):
        r = subprocess.run([sys.executable, "-c", code, path], env=env, capture_output=True)
        report(f"démarrage refusé ({label}) : {path.split('/')[1]}", r.returncode != 0)

# 2) les deux services démarrent avec une configuration valide
auth, app = load("auth_main", AUTH), load("app_main", APP)
report("auth-service et app-service s'importent", True)

# 3) contrôle POSITIF d'abord : un jeton d'auth-service est accepté par app-service
from fastapi import HTTPException
def accepted(token):
    try: app.get_current_user_email(token); return True
    except HTTPException: return False

good = auth.create_access_token({"sub": "a@b.c"})
report("jeton valide émis par auth-service", accepted(good))
if "jeton valide émis par auth-service" in failures:
    print("ARRÊT : le jeton valide est refusé, les tests négatifs ne sont pas interprétables")
    sys.exit(1)

# 4) contrôles négatifs
now = int(time.time())
report("jeton altéré refusé", not accepted(good[:-4] + "AAAA"))
report("jeton expiré refusé", not accepted(jwt.encode({"sub": "a@b.c", "exp": now - 60}, SECRET, algorithm="HS256")))
report("algorithme none refusé", not accepted(jwt.encode({"sub": "a@b.c", "exp": now + 60}, None, algorithm="none")))
report("autre secret refusé", not accepted(jwt.encode({"sub": "a@b.c", "exp": now + 60}, "x" * 40, algorithm="HS256")))
report("sans sub refusé", not accepted(jwt.encode({"exp": now + 60}, SECRET, algorithm="HS256")))
report("sans exp refusé", not accepted(jwt.encode({"sub": "a@b.c"}, SECRET, algorithm="HS256")))

sys.exit(1 if failures else 0)
