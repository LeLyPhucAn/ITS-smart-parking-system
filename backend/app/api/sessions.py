from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import admin_user
from app.db.session import db_session
from app.models import ParkingSession, Payment, Reservation, Slot, User
from app.services.pricing import calculate_parking_fee

router = APIRouter(prefix="/api/v1/sessions", tags=["sessions"])


@router.post("/check-in/{reservation_id}")
def check_in(reservation_id: int, admin: User = Depends(admin_user), db: Session = Depends(db_session)):
    reservation = db.get(Reservation, reservation_id)
    if not reservation or reservation.status != "assigned" or not reservation.slot_id:
        raise HTTPException(409, "Lượt xe chưa được xếp chỗ")
    slot = db.get(Slot, reservation.slot_id)
    if slot is None or slot.status == "occupied":
        raise HTTPException(409, "Vị trí không còn khả dụng")
    slot.status = "occupied"
    reservation.status = "checked_in"
    session = ParkingSession(plate=reservation.plate, slot_id=slot.id)
    db.add(session)
    db.commit()
    db.refresh(session)
    return {"id": session.id, "message": f"Đã nhận xe {reservation.plate} tại {slot.code}"}


@router.post("/{session_id}/check-out")
def check_out(session_id: int, admin: User = Depends(admin_user), db: Session = Depends(db_session)):
    session = db.get(ParkingSession, session_id)
    if not session or session.exit_at:
        raise HTTPException(404, "Không thấy lượt xe đang mở")
    now = datetime.now(timezone.utc)
    session.exit_at = now
    session.amount = calculate_parking_fee(session.entry_at, now)
    slot = db.get(Slot, session.slot_id)
    if slot:
        slot.status = "free"
    db.add(Payment(session_id=session.id, amount=session.amount, status="paid", method="cash_demo"))
    reservation = db.scalar(select(Reservation).where(Reservation.plate == session.plate, Reservation.status == "checked_in").order_by(Reservation.created_at.desc()))
    if reservation:
        reservation.status = "completed"
    db.commit()
    return {"message": f"Đã thanh toán mô phỏng {session.amount:,} VND", "amount": session.amount, "payment_status": "paid"}
