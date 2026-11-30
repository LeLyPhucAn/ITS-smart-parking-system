"""Greedy reservation allocator with time-conflict and vehicle-slot checks.

======================================================================
GHI CHÚ VẤN ĐÁP — THUẬT TOÁN ITS:
  - Mục 3.3.1: Thuật toán gợi ý và phân bổ vị trí đỗ tối ưu (Best-Fit / Ranked Scoring)
  - Mục 3.3.2: Kiểm soát xung đột đặt chỗ theo khoảng thời gian (Time-Overlap Check)
  - Mục 3.3.5: Luật quyết định phân bổ (assigned vs waitlisted)
======================================================================
"""


def intervals_overlap(start_a, end_a, start_b, end_b):
    # [3.3.2] Kiểm tra 2 khoảng thời gian [start_a, end_a) và [start_b, end_b) có giao nhau không
    return start_a < end_b and end_a > start_b


def _kind_rank(vehicle_type, slot_kind):
    # [3.3.1] Tính điểm ưu tiên (rank càng nhỏ càng ưu tiên — Best-Fit theo loại xe):
    #   - Xe ưu tiên (accessible): chỉ đỗ ô accessible (rank 0)
    #   - Xe điện (ev): ưu tiên ô sạc điện ev (rank 0), hết mới lấy ô thường standard (rank 1)
    #   - Xe thường (car): chỉ đỗ ô standard (rank 0)
    if vehicle_type == "accessible":
        return 0 if slot_kind == "accessible" else None
    if vehicle_type == "ev":
        return {"ev": 0, "standard": 1}.get(slot_kind)
    return 0 if slot_kind == "standard" else None


def choose_slot(request, slots, assigned):
    # [3.3.1] Duyệt toàn bộ ô đỗ để tìm ô tối ưu theo bộ tiêu chí (kind_rank, zone, code)
    candidates = []
    for slot in slots:
        if slot.status == "occupied":
            continue
        kind_rank = _kind_rank(request.vehicle_type, slot.kind)
        if kind_rank is None:
            continue
        # [3.3.2] Loại bỏ ô bị trùng lịch với các lượt đã xếp (assigned)
        conflict = any(
            old.slot_id == slot.id
            and intervals_overlap(request.start_at, request.end_at, old.start_at, old.end_at)
            for old in assigned
        )
        if not conflict:
            candidates.append((kind_rank, slot.zone, slot.code, slot))
    # Chọn ô có bộ giá trị (rank, khu, mã) nhỏ nhất (Best-Fit)
    return min(candidates, default=(None, None, None, None))[3]


def allocate_pending(pending, slots, already_assigned):
    """Mutate ORM reservation rows and return concise allocation totals."""
    # [3.3.1] Sắp xếp các yêu cầu chờ theo thứ tự ưu tiên: giờ vào sớm -> tạo trước -> id nhỏ (FCFS)
    assigned = list(already_assigned)
    assigned_count = 0
    waitlisted_count = 0
    for request in sorted(pending, key=lambda row: (row.start_at, row.created_at, row.id or 0)):
        slot = choose_slot(request, slots, assigned)
        if slot is None:
            # [3.3.5] Luật quyết định: Không còn ô phù hợp -> chuyển sang danh sách chờ (waitlisted)
            request.status = "waitlisted"
            request.slot_id = None
            waitlisted_count += 1
            continue
        # [3.3.5] Luật quyết định: Có ô phù hợp -> gán slot và chuyển trạng thái đã xếp (assigned)
        request.slot_id = slot.id
        request.status = "assigned"
        assigned.append(request)
        assigned_count += 1
    return {
        "assigned": assigned_count,
        "waitlisted": waitlisted_count,
        "message": f"Đã xếp {assigned_count} lượt; {waitlisted_count} lượt vào danh sách chờ",
    }
