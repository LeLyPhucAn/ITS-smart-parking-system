from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=True)

from app.api import allocation, auth, dashboard, reservations, sessions
from app.core.security import hash_password
from app.db.session import Base, Sessions, engine
from app.models import Reservation, Slot, User


def seed(db):
    if db.scalar(select(Slot.id).limit(1)) is None:
        for i in range(1, 25):
            kind = "accessible" if i < 3 else ("ev" if i in (7, 8, 15, 16) else "standard")
            db.add(Slot(code=f"A-{i:02}", zone="A", kind=kind))
        for i in range(1, 13):
            db.add(Slot(code=f"B-{i:02}", zone="B", kind="ev" if i in (3, 4) else "standard"))
    demo_users = [
        ("Quản trị viên", "admin@example.com", "", "admin123", "admin"),
        ("Nguyễn Minh Anh", "user@example.com", "0900000001", "user123", "user"),
    ]
    for name, email, phone, password, role in demo_users:
        exists = db.scalar(select(User.id).where(User.email == email))
        old_email = email.replace("@example.com", "@parkwise.demo")
        old_exists = db.scalar(select(User.id).where(User.email == old_email))
        if old_exists and not exists:
            u = db.scalar(select(User).where(User.email == old_email))
            if u:
                u.email = email
        elif not exists and not old_exists:
            db.add(User(name=name, email=email, phone=phone, password_hash=hash_password(password), role=role))
    db.flush()
    if db.scalar(select(Reservation.id).limit(1)) is None:
        start = datetime.now(timezone.utc) + timedelta(minutes=30)
        names = ["Nguyễn Minh Anh", "Trần Quốc Bảo", "Lê Thu Hà", "Phạm Gia Huy", "Vũ Khánh Linh", "Đỗ Hoàng Nam"]
        for i, name in enumerate(names):
            db.add(Reservation(customer_name=name, phone=f"09000000{i+1}", plate=f"30A-{12345+i:05}", vehicle_type="ev" if i == 1 else "car", start_at=start + timedelta(minutes=i * 15), end_at=start + timedelta(hours=3, minutes=i * 15)))
    db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    with Sessions() as db:
        seed(db)
    yield


app = FastAPI(title="ITS Smart Parking API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(reservations.router)
app.include_router(allocation.router)
app.include_router(sessions.router)


@app.get("/api/v1/health", tags=["system"])
def health():
    return {"status": "ok"}
