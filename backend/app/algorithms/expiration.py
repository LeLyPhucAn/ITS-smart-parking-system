"""Expire assigned reservations not checked in within the grace window.

======================================================================
GHI CHÚ VẤN ĐÁP — THUẬT TOÁN ITS:
  - Mục 3.3.2: Thuật toán tự hủy đặt chỗ quá hạn (TTL Expiry)
  - Mục 3.3.5: Luật quyết định giải phóng chỗ khi quá hạn 15 phút
======================================================================
"""
from datetime import datetime, timedelta, timezone
from sqlalchemy import select

# [3.3.2] Ngưỡng thời gian ân hạn (TTL / Grace Window) = 15 phút sau giờ dự kiến vào (start_at)
GRACE = timedelta(minutes=15)


def expire_unchecked_reservations(db, reservation_model, now=None):
    now = now or datetime.now(timezone.utc)
    # Chỉ kiểm tra các lượt đã xếp chỗ (assigned) nhưng xe chưa check-in vào bãi
    assigned = db.scalars(select(reservation_model).where(reservation_model.status == "assigned")).all()
    expired = 0
    for reservation in assigned:
        # [3.3.2 & 3.3.5] Nếu now > start_at + 15 phút -> chuyển sang 'expired' và giải phóng slot_id = None
        if reservation.start_at + GRACE < now:
            reservation.status = "expired"
            reservation.slot_id = None
            expired += 1
    return expired
