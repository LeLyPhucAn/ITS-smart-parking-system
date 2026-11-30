"""Slot allocation algorithm skeleton (TV4)."""


def intervals_overlap(start_a, end_a, start_b, end_b) -> bool:
    return start_a < end_b and end_a > start_b


def choose_slot(request, slots, assigned):
    return None


def allocate_pending(pending, slots, already_assigned) -> dict:
    return {
        "assigned": 0,
        "waitlisted": len(list(pending)),
        "message": "Thuật toán xếp chỗ chưa được cài đặt (TV4).",
    }
