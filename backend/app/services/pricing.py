"""Parking fee policy skeleton (TV4)."""
from datetime import datetime


def calculate_parking_fee(entry_at: datetime, exit_at: datetime) -> int:
    if exit_at <= entry_at:
        raise ValueError("Thời điểm ra phải sau thời điểm vào")
    return 0
