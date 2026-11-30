from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.expiration import expire_unchecked_reservations
from app.algorithms.parking_allocator import allocate_pending
from app.api.deps import admin_user
from app.db.session import db_session
from app.models import Reservation, Slot, User

router = APIRouter(prefix="/api/v1/allocations", tags=["allocation"])


@router.post("/run")
def allocate(admin: User = Depends(admin_user), db: Session = Depends(db_session)):
    expire_unchecked_reservations(db, Reservation)
    pending = db.scalars(select(Reservation).where(Reservation.status.in_(["pending", "waitlisted"])).order_by(Reservation.start_at, Reservation.created_at, Reservation.id)).all()
    slots = db.scalars(select(Slot).order_by(Slot.zone, Slot.code)).all()
    assigned = db.scalars(select(Reservation).where(Reservation.status == "assigned")).all()
    result = allocate_pending(pending, slots, assigned)
    db.commit()
    return result
