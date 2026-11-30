import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.algorithms.expiration import expire_unchecked_reservations
from app.algorithms.parking_allocator import allocate_pending, intervals_overlap
from app.api.sessions import check_in, check_out
from app.core.security import hash_password, issue_token, read_token, verify_password
from app.db.base import Base
from app.main import seed
from app.models import ParkingSession, Payment, Reservation, Slot, User
from app.schemas import Booking
from app.services.capacity import capacity_metrics
from app.services.pricing import calculate_parking_fee


def _make_memory_db():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    return sessionmaker(engine, expire_on_commit=False)


class ParkingRuleTests(unittest.TestCase):
    # TC-01: Khởi tạo 5 bảng CSDL, 36 vị trí đỗ (24 Khu A, 12 Khu B) và 2 tài khoản mẫu
    def test_tc01_seed_creates_36_slots_and_2_demo_users(self):
        SessionLocal = _make_memory_db()
        with SessionLocal() as db:
            seed(db)
            slots = db.scalars(select(Slot)).all()
            users = db.scalars(select(User)).all()
            self.assertEqual(len(slots), 36)
            self.assertEqual(sum(s.zone == "A" for s in slots), 24)
            self.assertEqual(sum(s.zone == "B" for s in slots), 12)
            self.assertEqual(sum(s.kind == "accessible" for s in slots), 2)
            self.assertEqual(sum(s.kind == "ev" for s in slots), 6)
            self.assertEqual(sum(s.kind == "standard" for s in slots), 28)
            self.assertEqual(len(users), 2)
            self.assertEqual({u.role for u in users}, {"admin", "user"})

    # TC-02: Bảo mật băm mật khẩu PBKDF2-HMAC-SHA256 & Bearer Token ký HMAC-SHA256
    def test_tc02_pbkdf2_password_and_hmac_token_roundtrip(self):
        stored = hash_password("admin123")
        self.assertIn("$", stored)
        self.assertTrue(verify_password("admin123", stored))
        self.assertFalse(verify_password("wrongpass", stored))
        token = issue_token(user_id=1, role="admin", ttl_seconds=3600)
        claims = read_token(token)
        self.assertIsNotNone(claims)
        self.assertEqual(claims["sub"], 1)
        self.assertEqual(claims["role"], "admin")
        expired_tok = issue_token(user_id=1, role="user", ttl_seconds=-10)
        self.assertIsNone(read_token(expired_tok))

    # TC-03: Phân bổ Best-Fit theo loại phương tiện (Ưu tiên, Sạc EV ưu tiên rồi dự phòng standard, xe thường)
    def test_tc03_ev_and_accessible_best_fit_ranking(self):
        start = datetime(2026, 12, 1, 2, tzinfo=timezone.utc)
        slots = [
            SimpleNamespace(id=1, code="A-01", zone="A", kind="accessible", status="free"),
            SimpleNamespace(id=2, code="A-03", zone="A", kind="standard", status="free"),
            SimpleNamespace(id=3, code="A-07", zone="A", kind="ev", status="free"),
        ]
        reqs = [
            SimpleNamespace(id=1, vehicle_type="accessible", start_at=start, end_at=start + timedelta(hours=1), created_at=start, status="pending", slot_id=None),
            SimpleNamespace(id=2, vehicle_type="ev", start_at=start, end_at=start + timedelta(hours=1), created_at=start, status="pending", slot_id=None),
            SimpleNamespace(id=3, vehicle_type="ev", start_at=start, end_at=start + timedelta(hours=1), created_at=start, status="pending", slot_id=None),
        ]
        res = allocate_pending(reqs, slots, [])
        self.assertEqual(res["assigned"], 3)
        self.assertEqual(reqs[0].slot_id, 1)  # accessible -> A-01
        self.assertEqual(reqs[1].slot_id, 3)  # EV 1st -> A-07 (ev rank 0)
        self.assertEqual(reqs[2].slot_id, 2)  # EV 2nd -> A-03 (standard fallback rank 1)

    # TC-04: Chống trùng lịch đặt chỗ theo khoảng thời gian & chuyển danh sách chờ (waitlisted)
    def test_overlapping_requests_do_not_share_a_slot(self):
        start = datetime(2026, 11, 30, 3, tzinfo=timezone.utc)
        slots = [SimpleNamespace(id=1, code="A-01", zone="A", kind="standard", status="free")]
        requests = [
            SimpleNamespace(id=1, vehicle_type="car", start_at=start, end_at=start + timedelta(hours=2), created_at=start, status="pending", slot_id=None),
            SimpleNamespace(id=2, vehicle_type="car", start_at=start + timedelta(minutes=30), end_at=start + timedelta(hours=1), created_at=start, status="pending", slot_id=None),
        ]

        result = allocate_pending(requests, slots, [])

        self.assertEqual(result["assigned"], 1)
        self.assertEqual(result["waitlisted"], 1)
        self.assertEqual(requests[0].slot_id, 1)
        self.assertIsNone(requests[1].slot_id)
        self.assertEqual(requests[1].status, "waitlisted")

    # TC-05: Tái sử dụng cùng 1 vị trí cho các khung giờ không giao nhau
    def test_non_overlapping_requests_can_reuse_a_slot(self):
        start = datetime(2026, 11, 30, 3, tzinfo=timezone.utc)
        slots = [SimpleNamespace(id=1, code="A-01", zone="A", kind="standard", status="free")]
        requests = [
            SimpleNamespace(id=1, vehicle_type="car", start_at=start, end_at=start + timedelta(hours=1), created_at=start, status="pending", slot_id=None),
            SimpleNamespace(id=2, vehicle_type="car", start_at=start + timedelta(hours=1), end_at=start + timedelta(hours=2), created_at=start, status="pending", slot_id=None),
        ]

        result = allocate_pending(requests, slots, [])

        self.assertEqual(result["assigned"], 2)
        self.assertEqual(requests[0].slot_id, requests[1].slot_id)
        self.assertFalse(intervals_overlap(requests[0].start_at, requests[0].end_at, requests[1].start_at, requests[1].end_at))

    # TC-06: Tự hủy đặt chỗ quá hạn giữ chỗ sau ngưỡng 15 phút (TTL / Grace Window)
    def test_tc06_expire_unchecked_reservations_after_15_minutes(self):
        SessionLocal = _make_memory_db()
        now = datetime(2026, 12, 1, 5, 0, tzinfo=timezone.utc)
        with SessionLocal() as db:
            seed(db)
            r_expired = Reservation(
                customer_name="Khách quá hạn", phone="0900000011", plate="51F-11111",
                vehicle_type="car", start_at=now - timedelta(minutes=20), end_at=now + timedelta(hours=1),
                status="assigned", slot_id=3,
            )
            r_valid = Reservation(
                customer_name="Khách còn hạn", phone="0900000012", plate="51F-22222",
                vehicle_type="car", start_at=now - timedelta(minutes=10), end_at=now + timedelta(hours=1),
                status="assigned", slot_id=4,
            )
            db.add_all([r_expired, r_valid])
            db.commit()
            count = expire_unchecked_reservations(db, Reservation, now=now)
            db.commit()
            self.assertEqual(count, 1)
            self.assertEqual(r_expired.status, "expired")
            self.assertIsNone(r_expired.slot_id)
            self.assertEqual(r_valid.status, "assigned")
            self.assertEqual(r_valid.slot_id, 4)

    # TC-07: Luồng xe vào/ra (Check-in / Check-out), tạo biên nhận payments và chặn check-out lặp
    def test_tc07_check_in_check_out_and_payment_flow(self):
        SessionLocal = _make_memory_db()
        now = datetime.now(timezone.utc)
        with SessionLocal() as db:
            seed(db)
            admin = db.scalar(select(User).where(User.role == "admin"))
            slot = db.scalar(select(Slot).where(Slot.code == "A-03"))
            res = Reservation(
                customer_name="Nguyễn Minh Anh", phone="0900000001", plate="51F-12345",
                vehicle_type="car", start_at=now, end_at=now + timedelta(hours=1),
                status="assigned", slot_id=slot.id,
            )
            db.add(res)
            db.commit()
            db.refresh(res)

            ci = check_in(res.id, admin=admin, db=db)
            self.assertEqual(db.get(Slot, slot.id).status, "occupied")
            self.assertEqual(db.get(Reservation, res.id).status, "checked_in")

            # Đẩy entry_at lùi 10 phút để tránh exit_at <= entry_at trong test tức thời
            sess = db.get(ParkingSession, ci["id"])
            sess.entry_at = datetime.now(timezone.utc) - timedelta(minutes=10)
            db.commit()

            co = check_out(sess.id, admin=admin, db=db)
            self.assertEqual(co["payment_status"], "paid")
            self.assertIn(co["amount"], (3000, 5000))
            self.assertEqual(db.get(Slot, slot.id).status, "free")
            self.assertEqual(db.get(Reservation, res.id).status, "completed")
            self.assertIsNotNone(db.scalar(select(Payment).where(Payment.session_id == sess.id)))

            # Chặn check-out lần 2 cùng phiên
            with self.assertRaises(HTTPException) as ctx:
                check_out(sess.id, admin=admin, db=db)
            self.assertEqual(ctx.exception.status_code, 404)

    # TC-08: Tính phí theo khung giờ ngày/đêm (3.000đ ban ngày, 5.000đ ban đêm, tối thiểu 1 giờ)
    def test_fee_uses_each_hour_start_and_minimum_one_hour(self):
        day_entry = datetime(2026, 11, 30, 10, tzinfo=timezone.utc)  # 17:00 Asia/Ho_Chi_Minh
        short_stay = calculate_parking_fee(day_entry, day_entry + timedelta(minutes=10))
        day_to_night = calculate_parking_fee(day_entry, day_entry + timedelta(hours=2))

        self.assertEqual(short_stay, 3000)
        self.assertEqual(day_to_night, 8000)

    # TC-09: Giám sát tỷ lệ lấp đầy, dự báo đỉnh 2 giờ (Sweep-line) & cảnh báo ngưỡng 80% / 95%
    def test_tc09_capacity_forecast_2h_and_threshold_alerts(self):
        now = datetime(2026, 12, 1, 2, 0, tzinfo=timezone.utc)
        # 10 ô, 5 đang đỗ (50%) + 3 lượt assigned đến trong 1 giờ tới -> đỉnh 80% (warning)
        slots_warn = [{"status": "occupied"}] * 5 + [{"status": "free"}] * 5
        res_warn = [
            SimpleNamespace(status="assigned", start_at=now + timedelta(minutes=30), end_at=now + timedelta(hours=2))
            for _ in range(3)
        ]
        m_warn = capacity_metrics(slots_warn, res_warn, now=now)
        self.assertEqual(m_warn["occupancy_percent"], 50.0)
        self.assertEqual(m_warn["forecast_percent_2h"], 80.0)
        self.assertEqual(m_warn["alerts"][0]["level"], "warning")

        # 10 ô, 10 đang đỗ (100%) -> critical (>= 95%)
        slots_crit = [{"status": "occupied"}] * 10
        m_crit = capacity_metrics(slots_crit, [], now=now)
        self.assertEqual(m_crit["occupancy_percent"], 100.0)
        self.assertEqual(m_crit["alerts"][0]["level"], "critical")

    # TC-10: Xử lý dữ liệu biên và đầu vào không hợp lệ (khung giờ ngược, check-in đơn chưa xếp chỗ)
    def test_tc10_invalid_inputs_and_edge_cases_rejected(self):
        now = datetime(2026, 12, 1, 2, 0, tzinfo=timezone.utc)
        with self.assertRaises(ValidationError):
            Booking(
                customer_name="Test User", phone="0900000099", plate="51F-99999",
                vehicle_type="car", start_at=now, end_at=now - timedelta(minutes=30),
            )
        with self.assertRaises(ValueError):
            calculate_parking_fee(now, now)
        SessionLocal = _make_memory_db()
        with SessionLocal() as db:
            seed(db)
            admin = db.scalar(select(User).where(User.role == "admin"))
            pending = Reservation(
                customer_name="Chưa xếp", phone="0900000098", plate="51F-88888",
                vehicle_type="car", start_at=now, end_at=now + timedelta(hours=1),
                status="pending", slot_id=None,
            )
            db.add(pending)
            db.commit()
            db.refresh(pending)
            with self.assertRaises(HTTPException) as ctx:
                check_in(pending.id, admin=admin, db=db)
            self.assertEqual(ctx.exception.status_code, 409)


if __name__ == "__main__":
    unittest.main()
