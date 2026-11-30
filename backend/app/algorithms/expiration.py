"""Expire assigned reservations not checked in within the grace window."""
from datetime import datetime, timedelta, timezone
from sqlalchemy import select

GRACE = timedelta(minutes=15)


def expire_unchecked_reservations(db, reservation_model, now=None):
    now = now or datetime.now(timezone.utc)
    assigned = db.scalars(select(reservation_model).where(reservation_model.status == "assigned")).all()
    expired = 0
    for reservation in assigned:
        if reservation.start_at + GRACE < now:
            reservation.status = "expired"
            reservation.slot_id = None
            expired += 1
    return expired
