"""Parking fee policy. Each started hour is charged at the rate for its start time."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

LOCAL_TZ = ZoneInfo("Asia/Bangkok")
DAY_RATE = 3000
NIGHT_RATE = 5000


def calculate_parking_fee(entry_at: datetime, exit_at: datetime) -> int:
    if exit_at <= entry_at:
        raise ValueError("Thời điểm ra phải sau thời điểm vào")
    duration_seconds = (exit_at - entry_at).total_seconds()
    billable_hours = max(1, int((duration_seconds + 3599) // 3600))
    total = 0
    cursor = entry_at
    for _ in range(billable_hours):
        local_hour = cursor.astimezone(LOCAL_TZ).hour
        total += DAY_RATE if 6 <= local_hour < 18 else NIGHT_RATE
        cursor += timedelta(hours=1)
    return total
