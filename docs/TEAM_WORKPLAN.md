# Kế hoạch chia việc nhóm — ITS Smart Parking

## Quy ước kỹ thuật

- **Stack thống nhất:** React + TypeScript + Vite (Frontend), FastAPI + SQLAlchemy (Backend), **SQLite** (`parking.db`, không cần Docker).
- **Nhánh tích hợp:** `develop` (được dựng từ khung nền chuẩn trên `main`).
- **Không commit trực tiếp lên `main` hoặc `develop`.** Mỗi thành viên tạo nhánh riêng từ `develop`, hoàn thiện đúng danh sách file được giao rồi mở Pull Request vào `develop`.
- Khi merge Pull Request (`feature/* -> develop` và `develop -> main`), chọn **Create a merge commit** để lưu rõ đóng góp của từng thành viên.

## Thành viên và phạm vi file sở hữu (không trùng lặp)

### TV1 — Lê Lý Phúc An: Backend Core, CSDL SQLite, Auth & API cốt lõi
- **Nhánh:** `feature/tv1-core-auth-db`
- **File sở hữu:**
  - `backend/app/main.py` (gắn `lifespan`, tạo bảng và `seed`)
  - `backend/app/core/security.py`
  - `backend/app/db/base.py`, `backend/app/db/session.py`
  - `backend/app/models/__init__.py`, `backend/app/models/entities.py`
  - `backend/app/schemas/__init__.py`, `backend/app/schemas/inputs.py`
  - `backend/app/api/deps.py`, `backend/app/api/auth.py`, `backend/app/api/dashboard.py`, `backend/app/api/reservations.py`
- **Nhiệm vụ:** Cấu hình SQLite (`PRAGMA foreign_keys=ON`, chuẩn hóa múi giờ UTC), định nghĩa model/schema, seed dữ liệu mẫu, đăng nhập/phân quyền (`admin`/`user`), API dashboard/slots/reservations.

### TV2 — Trần Quốc Hùng: Giao diện Người dùng (User Portal)
- **Nhánh:** `feature/tv2-user-portal`
- **File sở hữu:**
  - `frontend/src/pages/LoginPage.tsx`
  - `frontend/src/features/user/UserPortal.tsx`
  - `frontend/src/features/user/user.css` (nếu cần bổ sung CSS riêng cho User)
- **Nhiệm vụ:** Màn hình đăng nhập, sơ đồ chỗ trống, hiển thị gợi ý vị trí, đặt/hủy chỗ, lịch sử đặt chỗ và lịch sử vào/ra – thanh toán mô phỏng.
- **Lưu ý:** Không sửa file backend hoặc `AdminDashboard.tsx`.

### TV3 — Trần Quốc Huy: Giao diện Quản trị (Admin Dashboard) & Thống kê
- **Nhánh:** `feature/tv3-admin-dashboard`
- **File sở hữu:**
  - `frontend/src/features/admin/AdminDashboard.tsx`
  - `frontend/src/features/admin/admin.css` (nếu cần bổ sung CSS riêng cho Admin)
- **Nhiệm vụ:** Thẻ KPI tổng quan, sơ đồ màu trạng thái theo khu, cảnh báo & dự báo sức chứa, tra cứu biển số, thêm vị trí, nạp lượt mô phỏng, điều phối xếp chỗ, danh sách xe đang gửi và doanh thu.
- **Lưu ý:** Không sửa `LoginPage.tsx` hoặc `UserPortal.tsx`.

### TV4 — Nguyễn Khánh Đăng: Bộ thuật toán Giao thông Thông minh (ITS)
- **Nhánh:** `feature/tv4-allocation-algorithms`
- **File sở hữu:**
  - `backend/app/algorithms/parking_allocator.py`
  - `backend/app/algorithms/expiration.py`
  - `backend/app/services/capacity.py`
  - `backend/app/services/pricing.py`
  - `backend/app/api/allocation.py`
- **Nhiệm vụ:** Thuật toán gợi ý & phân bổ vị trí tối ưu, chống trùng lịch, tự hủy đặt chỗ quá hạn (TTL), tính phí linh hoạt, cảnh báo & dự báo tỷ lệ lấp đầy.
- **Lưu ý:** Giữ đúng chữ ký hàm đã khai báo sẵn trong khung nền để không gãy import của các module khác.

### TV5 — Huỳnh Công Tuấn: Nghiệp vụ xe vào/ra (Check-in/out) & Kiểm thử (QA)
- **Nhánh:** `feature/tv5-sessions-tests`
- **File sở hữu:**
  - `backend/app/api/sessions.py`
  - `backend/tests/` (`backend/tests/test_parking_rules.py` và các bộ kiểm thử bổ sung)
- **Nhiệm vụ:** Nghiệp vụ nhận xe (check-in), xe ra (check-out), tính & lưu thanh toán giả lập mà không xóa lịch sử; xây dựng và chạy bộ kiểm thử đơn vị (`unittest`) cho chức năng, thuật toán ITS và ca biên.

## Hợp đồng API dùng chung

- `GET /api/v1/health` (đã có sẵn trong khung nền)
- `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- `GET /api/v1/dashboard`, `GET /api/v1/slots`
- `POST /api/v1/reservations`, `POST /api/v1/reservations/batch`, `POST /api/v1/reservations/{id}/cancel`
- `POST /api/v1/slots`
- `POST /api/v1/allocations/run`
- `POST /api/v1/sessions/check-in/{reservation_id}`, `POST /api/v1/sessions/{session_id}/check-out`

## Thứ tự tích hợp vào `develop`

1. **Đợt 1 (Nền tảng):** TV1 hoàn thiện & merge `feature/tv1-core-auth-db` vào `develop`.
2. **Đợt 2 (Backend song song):** TV4 và TV5 kéo `develop` mới nhất, hoàn thiện nhánh của mình rồi mở PR merge vào `develop`.
3. **Đợt 3 (Frontend song song):** TV2 và TV3 kéo `develop` mới nhất, hoàn thiện giao diện, chạy thử trực tiếp với Backend rồi mở PR merge vào `develop`.
4. **Đợt 4 (Chốt demo):** Cả nhóm chạy kiểm thử `unittest` và kịch bản demo trên `develop`, sau đó mở PR `develop -> main`.

## Quy trình Git chuẩn cho từng thành viên

```powershell
# 1. Cấu hình đúng tên & email trùng tài khoản GitHub cá nhân
git config user.name "Ho Ten Thanh Vien"
git config user.email "email_github_cua_ban@gmail.com"

# 2. Kéo nhánh develop mới nhất và tạo nhánh riêng
git fetch origin
git checkout develop
git pull origin develop
git checkout -b feature/tv4-allocation-algorithms

# 3. Code đúng file thuộc phạm vi được giao và tự chạy kiểm tra
# 4. Commit theo từng đầu việc rõ ràng rồi đẩy nhánh lên GitHub
git status
git add backend/app/algorithms backend/app/services backend/app/api/allocation.py
git commit -m "feat(its): implement allocation, expiration, pricing and capacity services"
git push -u origin feature/tv4-allocation-algorithms
```

Sau khi push, mở Pull Request trên GitHub từ nhánh cá nhân vào `develop`.
