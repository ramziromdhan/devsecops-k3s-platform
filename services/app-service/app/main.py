from fastapi import FastAPI, Depends, HTTPException, Request, Query
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import create_engine, Column, Integer, String, DateTime, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session
from datetime import datetime, timezone
from pydantic import BaseModel
import json, logging, os, socket, sys, time
from prometheus_fastapi_instrumentator import Instrumentator
import jwt
from jwt.exceptions import InvalidTokenError
from prometheus_client import Counter

DATABASE_URL = os.environ["DATABASE_URL"]
SECRET_KEY   = os.environ["JWT_SECRET_KEY"]
if len(SECRET_KEY) < 32:
    raise RuntimeError("JWT_SECRET_KEY trop court (32 caractères minimum)")
ALGORITHM    = "HS256"

engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine)
Base = declarative_base()

class Item(Base):
    __tablename__ = "items"
    id          = Column(Integer, primary_key=True, index=True)
    title       = Column(String, index=True)
    description = Column(Text)
    owner_email = Column(String, index=True)
    created_at  = Column(DateTime, default=datetime.utcnow)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="http://auth-service/auth/token")

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

ROLE_USER, ROLE_ADMIN = "user", "admin"


def normalize_role(value) -> str:
    # Échec fermé : seule la chaîne exacte "admin" donne les droits d'administration.
    return ROLE_ADMIN if isinstance(value, str) and value == ROLE_ADMIN else ROLE_USER


_audit = logging.getLogger("audit")
_audit.setLevel(logging.INFO)
_audit.propagate = False
if not _audit.handlers:
    _handler = logging.StreamHandler(sys.stdout)
    _handler.setFormatter(logging.Formatter("%(message)s"))
    _audit.addHandler(_handler)


def audit(event: str, request: Request | None = None, **fields):
    record = {"ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
              "service": "app-service", "event": event}
    if request is not None:
        record["request_id"] = request.headers.get("x-request-id", "")
        record["src"] = request.headers.get("x-real-ip", "")
    record.update(fields)
    _audit.info(json.dumps(record, default=str))


AUTHZ_DENIED = Counter("app_authz_denied_total", "Refus d'autorisation", ["reason"])


def _decode(token: str) -> dict:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM], options={"require": ["exp", "sub"]})
    except InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    if not isinstance(payload.get("sub"), str) or not payload["sub"]:
        raise HTTPException(status_code=401, detail="Invalid token")
    return payload


def get_current_user_email(token: str = Depends(oauth2_scheme)):
    return _decode(token)["sub"]


def get_current_claims(token: str = Depends(oauth2_scheme)) -> dict:
    payload = _decode(token)
    # Le rôle du jeton n'est qu'une copie : absent ou inconnu, c'est "user".
    return {"email": payload["sub"], "role": normalize_role(payload.get("role"))}


def require_admin(request: Request, claims: dict = Depends(get_current_claims)) -> dict:
    if claims["role"] != ROLE_ADMIN:
        AUTHZ_DENIED.labels(reason="not_admin").inc()
        audit("authz_denied", request, path=request.url.path if request is not None else "")
        raise HTTPException(status_code=403, detail="Forbidden")
    return claims

class ItemCreate(BaseModel):
    title: str
    description: str

# 1. Déclaration de l'application FastAPI
app = FastAPI(title="App Service", version="1.0.0")

# Prometheus metrics endpoint
Instrumentator().instrument(app).expose(app)

# 2. Événement de démarrage avec boucle de retry (15 x 5s = 75s de tolérance)
@app.on_event("startup")
def startup():
    max_retries = 15
    for attempt in range(max_retries):
        try:
            Base.metadata.create_all(bind=engine)
            print(f"✅ Database connected on attempt {attempt + 1}")
            return
        except Exception as e:
            print(f"⏳ DB not ready ({attempt + 1}/{max_retries}): {e}")
            time.sleep(5)
    raise RuntimeError("❌ Could not connect to database")

# 3. Middlewares
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"]         = "DENY"
    response.headers["X-XSS-Protection"]        = "1; mode=block"
    return response

# 4. Routes
@app.get("/items")
def list_items(
    db: Session = Depends(get_db),
    email: str = Depends(get_current_user_email)
):
    return db.query(Item).filter(Item.owner_email == email).all()

@app.post("/items", status_code=201)
def create_item(
    item: ItemCreate,
    db: Session = Depends(get_db),
    email: str = Depends(get_current_user_email)
):
    db_item = Item(title=item.title, description=item.description, owner_email=email)
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    return db_item

@app.delete("/items/{item_id}")
def delete_item(
    item_id: int,
    db: Session = Depends(get_db),
    email: str = Depends(get_current_user_email)
):
    item = db.query(Item).filter(Item.id == item_id, Item.owner_email == email).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(item)
    db.commit()
    return {"message": "deleted"}

@app.get("/health")
def health():
    return {"status": "ok", "service": "app-service", "host": socket.gethostname()}


@app.get("/admin/items")
def admin_list_items(
    request: Request,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _admin: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(Item).order_by(Item.id).offset(offset).limit(limit).all()
    audit("admin_items_listed", request, count=len(rows))
    return [{"id": i.id, "title": i.title, "description": i.description,
             "owner_email": i.owner_email, "created_at": i.created_at} for i in rows]
