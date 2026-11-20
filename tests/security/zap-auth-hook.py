"""Hook ZAP : authentification JWT, renouvelée en arrière-plan."""
import json, os, threading, time, urllib.parse, urllib.request

RULE = "JWT Authentication"
REFRESH_SECONDS = 480        # le jeton dure 15 min


def _login(base, user, password):
    req = urllib.request.Request(
        base + "/auth/token",
        data=urllib.parse.urlencode({"username": user, "password": password}).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"}, method="POST")
    with urllib.request.urlopen(req, timeout=15) as r:
        body = json.loads(r.read().decode())
    token = body.get("access_token")
    if not isinstance(token, str) or not token.strip():
        raise RuntimeError("pas de JWT valide dans la réponse")
    return body.get("token_type", "bearer").capitalize(), token


def _install(zap, name, token_type, token):
    zap.replacer.add_rule(description=name, enabled=True, matchtype="REQ_HEADER",
                          matchregex=False, matchstring="Authorization",
                          replacement=f"{token_type} {token}")


def _refresh(zap, base, user, password, state):
    while True:
        time.sleep(REFRESH_SECONDS)
        try:
            token_type, token = _login(base, user, password)
            state["n"] += 1
            new = f"{RULE} {state['n']}"
            _install(zap, new, token_type, token)       # ajout avant retrait : pas de trou
            zap.replacer.remove_rule(state["name"])
            state["name"] = new
            print("[ZAP Hook] jeton renouvelé.", flush=True)
        except Exception as exc:                          # jamais le jeton ni le mot de passe
            print(f"[ZAP Hook] ERREUR de renouvellement : {type(exc).__name__}", flush=True)


def zap_started(zap, target):
    user = os.environ.get("TEST_USER")
    password = os.environ.get("TEST_PASS")

    if not user or not password:
        raise RuntimeError("[ZAP Hook] TEST_USER ou TEST_PASS absent")

    staging_url = os.environ.get("STAGING_URL", "").strip()

    if staging_url:
        parsed = urllib.parse.urlsplit(staging_url)
        if (
            parsed.scheme not in ("http", "https")
            or not parsed.netloc
            or parsed.username
            or parsed.password
            or parsed.query
            or parsed.fragment
        ):
            raise RuntimeError("[ZAP Hook] STAGING_URL invalide")
        base = staging_url.rstrip("/")
    else:
        parsed = urllib.parse.urlsplit(target)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise RuntimeError("[ZAP Hook] STAGING_URL absent et cible HTTP invalide")
        base = f"{parsed.scheme}://{parsed.netloc}"

    token_type, token = _login(base, user, password)
    _install(zap, RULE, token_type, token)

    state = {"n": 0, "name": RULE}
    threading.Thread(
        target=_refresh,
        args=(zap, base, user, password, state),
        daemon=True,
    ).start()

    print(
        "[ZAP Hook] Authentification JWT configurée, renouvellement toutes les 8 min.",
        flush=True,
    )
