# Runbook : gérer les administrateurs

Règles : jamais de mot de passe, de hash ni de jeton dans un ticket, un message ou un commit. Consigner chaque opération (qui, quand, pourquoi).

## 0. Fonction d'aide

Les commandes `psql` s'exécutent dans le pod `auth-db`, où les variables de l'image sont déjà définies.

    dbx() { kubectl -n devsecops-prod exec -i deploy/auth-db -- sh -c \
      'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -v email="$1"' _ "$1"; }

Vérifier le nom des variables (sans les valeurs) :

    kubectl -n devsecops-prod exec deploy/auth-db -- env | cut -d= -f1 | grep '^POSTGRES_'

## 1. Promouvoir

    EMAIL=utilisateur@example.com
    dbx "$EMAIL" <<'SQL'
    UPDATE users SET role='admin' WHERE email = :'email' AND is_active RETURNING id, email, role;
    SQL

Aucune ligne retournée : compte inexistant ou désactivé. Le nouvel administrateur doit se reconnecter pour obtenir un jeton avec le rôle.

## 2. Vérifier

    dbx x <<'SQL'
    SELECT id, email, role, is_active FROM users WHERE role='admin' ORDER BY id;
    SQL

## 3. Rétrograder (garde-fou : il reste un autre administrateur actif)

    dbx "$EMAIL" <<'SQL'
    UPDATE users SET role='user'
    WHERE email = :'email' AND role='admin'
      AND (SELECT count(*) FROM users WHERE role='admin' AND is_active AND email <> :'email') >= 1
    RETURNING id, email, role;
    SQL

Aucune ligne : ce n'est pas un administrateur, ou c'est le dernier actif.

## 4. Compte compromis

Préférer l'API (`PATCH /auth/admin/users/{id}/status`), sinon :

    dbx "$EMAIL" <<'SQL'
    UPDATE users SET is_active=false WHERE email = :'email' RETURNING id, email, is_active;
    SQL

Effet : connexion et routes d'`auth-service` refusées immédiatement. Le jeton reste accepté par `app-service` jusqu'à 15 minutes. Pour couper plus vite, renouveler `jwt-secret` et redémarrer les services (voir INC-001) : toutes les sessions sont alors invalidées.

## 5. Plus aucun administrateur actif

Promouvoir un autre compte actif (section 1). Documenter l'incident.
