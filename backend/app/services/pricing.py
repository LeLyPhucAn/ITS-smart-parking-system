"""Parking fee policy. Each started hour is charged at the rate for its start time.

======================================================================
GHI CHÚ VẤN ĐÁP — THUẬT TOÁN ITS:
  - Mục 3.3.3: Thuật toán tính phí linh hoạt theo khung giờ (Tiered Pricing)
    + Ban ngày (06:00 - <18:00 giờ VN): 3.000 VNĐ/giờ
    + Ban đêm (18:00 - <06:00 giờ VN): 5.000 VNĐ/giờ
    + Làm tròn lên theo từng block 1 giờ (tối thiểu 1 giờ)
======================================================================
"""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

LOCAL_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
DAY_RATE = 3000    # Đơn giá ban ngày (06:00 - 17:59)
NIGHT_RATE = 5000  # Đơn giá ban đêm (18:00 - 05:59)


def calculate_parking_fee(entry_at: datetime, exit_at: datetime) -> int:
    if exit_at <= entry_at:
        raise ValueError("Thời điểm ra phải sau thời điểm vào")
    duration_seconds = (exit_at - entry_at).total_seconds()
    # [3.3.3] Làm tròn lên theo từng giờ gửi: (seconds + 3599) // 3600, tối thiểu 1 giờ
    billable_hours = max(1, int((duration_seconds + 3599) // 3600))
    total = 0
    cursor = entry_at
    # [3.3.3] Duyệt từng giờ bắt đầu từ entry_at, quy đổi sang múi giờ VN để áp mức giá theo khung giờ
    for _ in range(billable_hours):
        local_hour = cursor.astimezone(LOCAL_TZ).hour
        total += DAY_RATE if 6 <= local_hour < 18 else NIGHT_RATE
        cursor += timedelta(hours=1)
    return total
