import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.algorithms.parking_allocator import allocate_pending, intervals_overlap
from app.services.pricing import calculate_parking_fee


class ParkingRuleTests(unittest.TestCase):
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

    def test_fee_uses_each_hour_start_and_minimum_one_hour(self):
        day_entry = datetime(2026, 11, 30, 10, tzinfo=timezone.utc)  # 17:00 Bangkok
        short_stay = calculate_parking_fee(day_entry, day_entry + timedelta(minutes=10))
        day_to_night = calculate_parking_fee(day_entry, day_entry + timedelta(hours=2))

        self.assertEqual(short_stay, 3000)
        self.assertEqual(day_to_night, 8000)


if __name__ == "__main__":
    unittest.main()
