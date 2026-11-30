"""Greedy reservation allocator with time-conflict and vehicle-slot checks."""

def intervals_overlap(start_a, end_a, start_b, end_b):
    return start_a < end_b and end_a > start_b


def _kind_rank(vehicle_type, slot_kind):
    if vehicle_type == "accessible":
        return 0 if slot_kind == "accessible" else None
    if vehicle_type == "ev":
        return {"ev": 0, "standard": 1}.get(slot_kind)
    return 0 if slot_kind == "standard" else None


def choose_slot(request, slots, assigned):
    candidates = []
    for slot in slots:
        if slot.status == "occupied":
            continue
        kind_rank = _kind_rank(request.vehicle_type, slot.kind)
        if kind_rank is None:
            continue
        conflict = any(
            old.slot_id == slot.id
            and intervals_overlap(request.start_at, request.end_at, old.start_at, old.end_at)
            for old in assigned
        )
        if not conflict:
            candidates.append((kind_rank, slot.zone, slot.code, slot))
    return min(candidates, default=(None, None, None, None))[3]


def allocate_pending(pending, slots, already_assigned):
    """Mutate ORM reservation rows and return concise allocation totals."""
    assigned = list(already_assigned)
    assigned_count = 0
    waitlisted_count = 0
    for request in sorted(pending, key=lambda row: (row.start_at, row.created_at, row.id or 0)):
        slot = choose_slot(request, slots, assigned)
        if slot is None:
            request.status = "waitlisted"
            request.slot_id = None
            waitlisted_count += 1
            continue
        request.slot_id = slot.id
        request.status = "assigned"
        assigned.append(request)
        assigned_count += 1
    return {
        "assigned": assigned_count,
        "waitlisted": waitlisted_count,
        "message": f"Đã xếp {assigned_count} lượt; {waitlisted_count} lượt vào danh sách chờ",
    }
