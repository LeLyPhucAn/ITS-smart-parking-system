from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.expiration import expire_unchecked_reservations
from app.api.deps import current_user
from app.db.session import db_session
from app.models import ParkingSession, Reservation, Slot, User
from app.services.capacity import capacity_metrics
from app.services.pricing import LOCAL_TZ

router = APIRouter(prefix="/api/v1", tags=["dashboard"])


def slot_out(slot: Slot, db: Session):
    now = datetime.now(timezone.utc)
    active = db.scalar(select(Reservation.id).where(Reservation.slot_id == slot.id, Reservation.status == "assigned", Reservation.start_at <= now, Reservation.end_at > now).limit(1))
    status = "occupied" if slot.status == "occupied" else ("reserved" if active else "free")
    return {"id": slot.id, "code": slot.code, "zone": slot.zone, "kind": slot.kind, "status": status}


def reservation_out(row: Reservation, db: Session):
    slot = db.get(Slot, row.slot_id) if row.slot_id else None
    return {"id": row.id, "customer_name": row.customer_name, "phone": row.phone, "plate": row.plate, "vehicle_type": row.vehicle_type, "start_at": row.start_at.isoformat(), "end_at": row.end_at.isoformat(), "status": row.status, "slot_code": slot.code if slot else None}


@router.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(db_session)):
    expire_unchecked_reservations(db, Reservation)
    db.commit()
    slots = db.scalars(select(Slot).order_by(Slot.zone, Slot.code)).all()
    all_reservations = db.scalars(select(Reservation).where(Reservation.status == "assigned")).all()
    query = select(Reservation).order_by(Reservation.created_at.desc()).limit(100)
    if user.role != "admin":
        query = select(Reservation).where(Reservation.phone == user.phone).order_by(Reservation.created_at.desc()).limit(100)
    rows = db.scalars(query).all()
    plates = {row.plate for row in rows}
    session_query = select(ParkingSession).order_by(ParkingSession.entry_at.desc()).limit(50)
    if user.role != "admin":
        session_query = select(ParkingSession).where(ParkingSession.plate.in_(plates or [""])).order_by(ParkingSession.entry_at.desc()).limit(50)
    sessions = db.scalars(session_query).all()
    mapped = [slot_out(slot, db) for slot in slots]
    today_local = datetime.now(LOCAL_TZ).date()
    return {
        "capacity": capacity_metrics(mapped, all_reservations),
        "summary": {
            "total_slots": len(mapped),
            "free_slots": sum(s["status"] == "free" for s in mapped),
            "occupied_slots": sum(s["status"] == "occupied" for s in mapped),
            "reserved_slots": sum(s["status"] == "reserved" for s in mapped),
            "pending_requests": sum(r.status in ("pending", "waitlisted") for r in rows),
            "today_revenue": sum(s.amount for s in sessions if s.exit_at and s.exit_at.astimezone(LOCAL_TZ).date() == today_local),
        },
        "slots": mapped,
        "reservations": [reservation_out(row, db) for row in rows],
        "sessions": [{"id": s.id, "plate": s.plate, "slot_code": db.get(Slot, s.slot_id).code, "entry_at": s.entry_at.isoformat(), "exit_at": s.exit_at.isoformat() if s.exit_at else None, "amount": s.amount} for s in sessions],
    }


@router.get("/slots")
def list_slots(user: User = Depends(current_user), db: Session = Depends(db_session)):
    return [slot_out(slot, db) for slot in db.scalars(select(Slot).order_by(Slot.zone, Slot.code)).all()]
