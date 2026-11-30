"""Capacity occupancy and forecast skeleton (TV4)."""


def capacity_metrics(slots, reservations=(), now=None) -> dict:
    total = len(slots)
    occupied = sum(slot["status"] == "occupied" for slot in slots)
    reserved = sum(slot["status"] == "reserved" for slot in slots)
    free = total - occupied - reserved
    current_percent = round(((occupied + reserved) / total) * 100, 1) if total else 0
    return {
        "total": total,
        "free": free,
        "occupied": occupied,
        "reserved": reserved,
        "occupancy_percent": current_percent,
        "forecast_percent_2h": current_percent,
        "alerts": [],
    }
