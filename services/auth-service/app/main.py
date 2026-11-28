from fastapi import FastAPI, Depends, HTTPException, status, Request, Query
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy import create_engine, text, Column, Integer, String, Boolean, DateTime
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session
from passlib.context import CryptContext
from datetime import datetime, timedelta, timezone
from pydantic import BaseModel, ConfigDict, EmailStr
import json, logging, os, socket, sys, time
from prometheus_client import Counter
from prometheus_fastapi_instrumentator import Instrumentator
import jwt
from jwt.exceptions import InvalidTokenError

DATABASE_URL = os.environ["DATABASE_URL"]          # KeyError au démarrage si absent
SECRET_KEY   = os.environ["JWT_SECRET_KEY"]
if len(SECRET_KEY) < 32:
    raise RuntimeError("JWT_SECRET_KEY trop court (32 caractères minimum)")
ALGORITHM    = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 15

ROLE_USER, ROLE_ADMIN = "user", "admin"


def normalize_role(value) -> str:
    # Échec fermé : seule la chaîne exacte "admin" donne les droits d'administration.
    return ROLE_ADMIN if isinstance(value, str) and value == ROLE_ADMIN else ROLE_USER


# ── Journal d'audit (JSON, sans donnée sensible) et métriques ────
_audit = logging.getLogger("audit")
_audit.setLevel(logging.INFO)
_audit.propagate = False
if not _audit.handlers:
    _handler = logging.StreamHandler(sys.stdout)
    _handler.setFormatter(logging.Formatter("%(message)s"))
    _audit.addHandler(_handler)


def audit(event: str, request: Request | None = None, **fields):
    record = {"ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
              "service": "auth-service", "event": event}
    if request is not None:
        record["request_id"] = request.headers.get("x-request-id", "")
        record["src"] = request.headers.get("x-real-ip", "")
    record.update(fields)
    _audit.info(json.dumps(record, default=str))


AUTHZ_DENIED = Counter("auth_authz_denied_total", "Refus d'autorisation", ["reason"])
LOGIN_FAILED = Counter("auth_login_failed_total", "Échecs de connexion", ["reason"])
ROLE_ATTEMPT = Counter("auth_register_role_attempt_total", "Inscriptions contenant un champ role")

# 1. Déclaration UNIQUE de l'application FastAPI D'ABORD
app = FastAPI(title="Auth Service", version="1.1.0")

# 2. lancer l'instrumentation Prometheus
Instrumentator().instrument(app).expose(app)


engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine)
Base = declarative_base()


class User(Base):
    __tablename__ = "users"
    id               = Column(Integer, primary_key=True, index=True)
    email            = Column(String, unique=True, index=True)
    hashed_password  = Column(String)
    is_active        = Column(Boolean, default=True)
    role             = Column(String(16), nullable=False, default=ROLE_USER, server_default=ROLE_USER)
    created_at       = Column(DateTime, default=datetime.utcnow)


def migrate_roles(conn):
    # create_all() ne modifie pas une table existante : migration idempotente.
    # Le verrou consultatif évite que deux réplicas migrent en même temps.
    conn.execute(text("SELECT pg_advisory_xact_lock(727274)"))
    conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(16) NOT NULL DEFAULT 'user'"))
    conn.execute(text("""
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_role_check') THEN
                ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'));
            END IF;
        END $$;
    """))


# 2. Gestionnaire de démarrage avec Retry (seul endroit où create_all et la migration sont appelés)
@app.on_event("startup")
def startup():
    """Connexion DB avec retry : attend que PostgreSQL soit prêt."""
    max_retries = 15
    for attempt in range(max_retries):
        try:
            Base.metadata.create_all(bind=engine)
            with engine.begin() as conn:
                migrate_roles(conn)
            print(f"✅ Database connected on attempt {attempt + 1}")
            return
        except Exception as e:
            print(f"⏳ DB not ready (attempt {attempt + 1}/{max_retries}): {e}")
            time.sleep(5)
    raise RuntimeError("❌ Could not connect to database after multiple retries")


# ── Auth utils ────────────────────────────────────────────────────
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def verify_password(plain, hashed):
    return pwd_context.verify(plain, hashed)


def get_password_hash(password):
    return pwd_context.hash(password)


def create_access_token(data: dict):
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM], options={"require": ["exp", "sub"]})
    except InvalidTokenError:
        raise credentials_exception
    email = payload.get("sub")
    if not isinstance(email, str) or not email:
        raise credentials_exception
    user = db.query(User).filter(User.email == email).first()
    # Un compte désactivé est refusé même avec un jeton encore valide.
    if user is None or not user.is_active:
        raise credentials_exception
    return user


def require_admin(request: Request, user: User = Depends(get_current_user)):
    # Le rôle est lu en base (source de vérité), pas dans le jeton.
    if normalize_role(user.role) != ROLE_ADMIN:
        AUTHZ_DENIED.labels(reason="not_admin").inc()
        audit("authz_denied", request, user_id=user.id, path=request.url.path)
        raise HTTPException(status_code=403, detail="Forbidden")
    return user


# ── Schemas ───────────────────────────────────────────────────────
class UserCreate(BaseModel):
    # extra="allow" : un champ "role" envoyé par le client est reçu, détecté, puis ignoré.
    model_config = ConfigDict(extra="allow")
    email: EmailStr
    password: str


class StatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_active: bool


class Token(BaseModel):
    access_token: str
    token_type: str


# ── Middleware & Routes ────────────────────────────────────────────
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"]  = "nosniff"
    response.headers["X-Frame-Options"]          = "DENY"
    response.headers["X-XSS-Protection"]         = "1; mode=block"
    response.headers["Referrer-Policy"]           = "strict-origin-when-cross-origin"
    response.headers["Content-Security-Policy"]   = "default-src 'none'"
    return response


@app.post("/auth/register", status_code=201)
def register(request: Request, user: UserCreate, db: Session = Depends(get_db)):
    if user.model_extra and "role" in user.model_extra:
        ROLE_ATTEMPT.inc()
        audit("register_role_ignored", request)
    existing = db.query(User).filter(User.email == user.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    db_user = User(
        email=user.email,
        hashed_password=get_password_hash(user.password),
        role=ROLE_USER,          # imposé côté serveur, jamais lu depuis la requête
    )
    db.add(db_user)
    db.commit()
    return {"message": "User created", "email": user.email}


@app.post("/auth/token", response_model=Token)
def login(request: Request, form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == form_data.username).first()
    password_ok = bool(user) and verify_password(form_data.password, user.hashed_password)
    if not password_ok:
        LOGIN_FAILED.labels(reason="bad_credentials").inc()
        audit("login_failed", request, reason="bad_credentials")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect credentials")
    if not user.is_active:
        # Même message que pour un mauvais mot de passe : l'état du compte n'est pas révélé.
        LOGIN_FAILED.labels(reason="inactive").inc()
        audit("login_failed", request, reason="inactive", user_id=user.id)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect credentials")
    token = create_access_token(data={"sub": user.email, "role": normalize_role(user.role)})
    # "bearer" is the OAuth2 token scheme name (RFC 6750), not a password
    return {"access_token": token, "token_type": "bearer"}  # nosec B105


@app.get("/auth/me")
def get_me(current_user: User = Depends(get_current_user)):
    return {"email": current_user.email, "is_active": current_user.is_active,
            "role": normalize_role(current_user.role)}


@app.post("/auth/refresh", response_model=Token)
def refresh_token(current_user: User = Depends(get_current_user)):
    token = create_access_token(
        data={"sub": current_user.email, "role": normalize_role(current_user.role)}
    )
    # "bearer" is the OAuth2 token scheme name (RFC 6750), not a password
    return {"access_token": token, "token_type": "bearer"}  # nosec B105


@app.get("/auth/admin/users")
def admin_list_users(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(User).order_by(User.id).offset(offset).limit(limit).all()
    return [{"id": u.id, "email": u.email, "role": normalize_role(u.role),
             "is_active": u.is_active, "created_at": u.created_at} for u in rows]


@app.patch("/auth/admin/users/{user_id}/status")
def admin_set_status(
    user_id: int,
    body: StatusUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user_id == admin.id:
        audit("admin_status_refused", request, actor=admin.id, target=user_id, reason="self")
        raise HTTPException(status_code=400, detail="You cannot change your own status")

    # Verrou sur les administrateurs actifs (ordre stable : pas d'interblocage), puis relecture
    # de l'acteur : deux administrateurs ne peuvent pas se désactiver mutuellement en parallèle.
    active_admins = (
        db.query(User).populate_existing()
        .filter(User.role == ROLE_ADMIN, User.is_active.is_(True))
        .order_by(User.id).with_for_update().all()
    )
    if admin.id not in {a.id for a in active_admins}:
        db.rollback()
        raise HTTPException(status_code=403, detail="Forbidden")

    target = db.query(User).populate_existing().filter(User.id == user_id).with_for_update().first()
    if target is None:
        db.rollback()
        raise HTTPException(status_code=404, detail="User not found")

    if (not body.is_active) and normalize_role(target.role) == ROLE_ADMIN and target.is_active:
        if not [a for a in active_admins if a.id != target.id]:
            db.rollback()
            raise HTTPException(status_code=409, detail="Cannot deactivate the last active administrator")

    previous = target.is_active
    target.is_active = body.is_active
    db.commit()
    audit("admin_status_changed", request, actor=admin.id, target=target.id,
          previous=previous, new=body.is_active)
    return {"id": target.id, "is_active": target.is_active}


@app.get("/health")
def health():
    return {"status": "ok", "service": "auth-service", "host": socket.gethostname()}
