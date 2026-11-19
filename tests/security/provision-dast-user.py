import json
import os
import urllib.error
import urllib.parse
import urllib.request

base_url = os.environ["STAGING_URL"].rstrip("/")
email = os.environ["TEST_USER"]
password = os.environ["TEST_PASS"]


def post(path, data, content_type):
    request = urllib.request.Request(
        base_url + path,
        data=data,
        headers={"Content-Type": content_type},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()


# Création du compte si nécessaire.
status, _ = post(
    "/auth/register",
    json.dumps({"email": email, "password": password}).encode(),
    "application/json",
)

if status == 201:
    print("Compte DAST créé.")
elif status == 400:
    print("Compte déjà présent ou inscription refusée ; vérification du login.")
else:
    raise SystemExit(f"Échec inscription : HTTP {status}")

# Vérification effective des identifiants.
status, body = post(
    "/auth/token",
    urllib.parse.urlencode({
        "username": email,
        "password": password,
    }).encode(),
    "application/x-www-form-urlencoded",
)

if status != 200:
    raise SystemExit(f"Authentification impossible : HTTP {status}")

token = json.loads(body).get("access_token")

if not isinstance(token, str) or not token.strip():
    raise SystemExit("JWT absent ou invalide.")

print("Authentification du compte DAST réussie.")
