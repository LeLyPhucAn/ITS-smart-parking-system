"""Current occupancy and near-term capacity alerts for the admin dashboard."""
from datetime import datetime, timedelta, timezone


def capacity_metrics(slots, reservations=(), now=None):
    now = now or datetime.now(timezone.utc)
    total = len(slots)
    occupied = sum(slot["status"] == "occupied" for slot in slots)
    reserved = sum(slot["status"] == "reserved" for slot in slots)
    free = total - occupied - reserved
    current_percent = round(((occupied + reserved) / total) * 100, 1) if total else 0
    horizon = now + timedelta(hours=2)
    active = [row for row in reservations if row.status == "assigned" and row.end_at > now and row.start_at < horizon]
    points = {now}
    points.update(max(now, row.start_at) for row in active)
    peak = max((occupied + sum(row.start_at <= point < row.end_at for row in active) for point in points), default=occupied)
    forecast_percent = round((peak / total) * 100, 1) if total else 0
    alerts = []
    if max(current_percent, forecast_percent) >= 95:
        alerts.append({"level": "critical", "message": "Bãi hiện tại hoặc dự kiến gần đầy trong 2 giờ tới."})
    elif max(current_percent, forecast_percent) >= 80:
        alerts.append({"level": "warning", "message": "Công suất cao; hãy theo dõi các lượt sắp đến."})
    return {
        "total": total,
        "free": free,
        "occupied": occupied,
        "reserved": reserved,
        "occupancy_percent": current_percent,
        "forecast_percent_2h": forecast_percent,
        "alerts": alerts,
    }
