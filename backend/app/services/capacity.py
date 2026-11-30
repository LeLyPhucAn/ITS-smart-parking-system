"""Current occupancy indicators used by the admin dashboard."""

def capacity_metrics(slots):
    total = len(slots)
    occupied = sum(s["status"] == "occupied" for s in slots)
    reserved = sum(s["status"] == "reserved" for s in slots)
    free = total - occupied - reserved
    ratio = round(((occupied + reserved) / total) * 100, 1) if total else 0
    alerts = []
    if ratio >= 95:
        alerts.append({"level": "critical", "message": "Bãi gần đầy, còn rất ít vị trí."})
    elif ratio >= 80:
        alerts.append({"level": "warning", "message": "Công suất bãi cao, nên theo dõi lượt mới."})
    return {"total": total, "free": free, "occupied": occupied, "reserved": reserved, "occupancy_percent": ratio, "alerts": alerts}
