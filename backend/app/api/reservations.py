from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dashboard import reservation_out, slot_out
from app.api.deps import admin_user, current_user
from app.db.session import db_session
from app.models import Reservation, Slot, User
from app.schemas import Booking, SlotInput

router = APIRouter(prefix="/api/v1", tags=["reservations", "parking"])


@router.post("/reservations", status_code=201)
def reserve(payload: Booking, user: User = Depends(current_user), db: Session = Depends(db_session)):
    values = payload.model_dump()
    values.update(customer_name=user.name, phone=user.phone, plate=values["plate"].upper().replace(" ", ""))
    row = Reservation(**values)
    db.add(row)
    db.commit()
    db.refresh(row)
    return reservation_out(row, db)


@router.post("/reservations/batch", status_code=201)
def reserve_batch(payload: list[Booking], admin: User = Depends(admin_user), db: Session = Depends(db_session)):
    if not payload or len(payload) > 200:
        raise HTTPException(400, "Batch cần từ 1 đến 200 đăng ký")
    rows = []
    for item in payload:
        values = item.model_dump()
        values["plate"] = values["plate"].upper().replace(" ", "")
        rows.append(Reservation(**values))
    db.add_all(rows)
    db.commit()
    return {"created": len(rows), "message": f"Đã tạo {len(rows)} lượt đăng ký mô phỏng"}


@router.post("/slots", status_code=201)
def create_slot(payload: SlotInput, admin: User = Depends(admin_user), db: Session = Depends(db_session)):
    code = payload.code.upper().strip()
    if db.scalar(select(Slot.id).where(Slot.code == code)):
        raise HTTPException(409, "Mã vị trí đã tồn tại")
    slot = Slot(code=code, zone=payload.zone.upper().strip(), kind=payload.kind, status="free")
    db.add(slot)
    db.commit()
    db.refresh(slot)
    return slot_out(slot, db)


@router.post("/reservations/{reservation_id}/cancel")
def cancel(reservation_id: int, user: User = Depends(current_user), db: Session = Depends(db_session)):
    reservation = db.get(Reservation, reservation_id)
    if reservation is None:
        raise HTTPException(404, "Không tìm thấy lượt đăng ký")
    if user.role != "admin" and reservation.phone != user.phone:
        raise HTTPException(403, "Bạn chỉ có thể hủy lượt của mình")
    if reservation.status in ("checked_in", "completed"):
        raise HTTPException(409, "Xe đã vào bãi hoặc lượt đã hoàn tất")
    reservation.status = "cancelled"
    reservation.slot_id = None
    db.commit()
    return {"message": "Đã hủy yêu cầu"}
