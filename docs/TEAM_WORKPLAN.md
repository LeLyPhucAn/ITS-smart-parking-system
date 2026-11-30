# Kế hoạch chia việc nhóm — ITS Smart Parking

## Quy ước kỹ thuật

Demo dùng React/TypeScript, FastAPI, SQLAlchemy và PostgreSQL qua Docker Compose. Ảnh phân công ban đầu ghi Flask/SQLite cho TV1; nhóm đã chọn baseline FastAPI/PostgreSQL trước đó để giữ đồng nhất code. Nếu giảng viên bắt buộc Flask/SQLite, cả nhóm cần đổi stack thống nhất trước khi tiếp tục.

Nhánh tích hợp là `feature/its-parking-demo`. Không commit trực tiếp lên `main`. Các branch thành viên được tạo từ cùng baseline; mỗi người sửa đúng ownership bên dưới rồi mở PR vào nhánh tích hợp.

## Thành viên và ownership

### TV1 — Lê Lý Phúc An: backend core, database, auth và quản lý bãi

- Files: `backend/app/main.py`, `backend/app/api/auth.py`, `backend/app/api/deps.py`, `backend/app/api/reservations.py`, `backend/app/db/`, `backend/app/models/`, `backend/app/schemas/`, `backend/app/core/security.py`.
- Nhiệm vụ: cấu hình DB, model/schema, seed idempotent, đăng nhập và quyền user/admin, tạo/hủy lượt, quản lý vị trí và hợp đồng API.
- Branch: `feature/tv1-core-auth-db`.
- Phối hợp TV4/TV5 khi thay đổi trạng thái hoặc API model.

### TV2 — Trần Quốc Hùng: giao diện người dùng

- Files: `frontend/src/features/user/UserPortal.tsx`; phối hợp thay đổi `frontend/src/services/api.ts` và `frontend/src/App.tsx` với TV1.
- Nhiệm vụ: bản đồ chỗ, gửi/hủy đặt chỗ, trạng thái/lịch sử cá nhân, thông tin thanh toán mô phỏng.
- Branch: `feature/tv2-user-portal`.
- Không sửa backend model; trao đổi nếu cần thêm API.

### TV3 — Trần Quốc Huy: giao diện quản trị và báo cáo

- Files: `frontend/src/features/admin/AdminDashboard.tsx`; phần style admin trong `frontend/src/style.css`.
- Nhiệm vụ: dashboard, sơ đồ trạng thái, cảnh báo/dự báo sức chứa, tra cứu, điều phối, thống kê doanh thu.
- Branch: `feature/tv3-admin-dashboard`.
- Không sửa các trang user; thống nhất kiểu dữ liệu dashboard qua `frontend/src/App.tsx`.

### TV4 — Nguyễn Khánh Đăng: thuật toán ITS

- Files: `backend/app/algorithms/`, `backend/app/services/capacity.py`, `backend/app/services/pricing.py`.
- Nhiệm vụ: xếp chỗ theo loại xe và khoảng thời gian, tránh xung đột, hết hạn giữ chỗ, phí theo giờ, cảnh báo và dự báo lấp đầy.
- Branch: `feature/tv4-allocation-algorithms`.
- Không sửa schema; đề xuất thay đổi cho TV1.

### TV5 — Huỳnh Công Tuấn: nghiệp vụ xe vào/ra và kiểm thử

- Files: `backend/app/api/sessions.py`, `backend/tests/`.
- Nhiệm vụ: check-in/out, tính và lưu phí, bảo toàn lịch sử; kiểm thử nghiệp vụ và ca biên thuật toán. OCR/camera là phần mở rộng, luồng nhập/xác nhận thủ công vẫn phải chạy.
- Branch: `feature/tv5-sessions-tests`.
- Không xóa lịch sử sau checkout; phối hợp TV1 về `ParkingSession` và `Payment`.

## API dùng chung

- `POST /api/v1/auth/login`, `GET /api/v1/auth/me`.
- `GET /api/v1/dashboard`, `GET /api/v1/slots`.
- `POST /api/v1/reservations`, `POST /api/v1/reservations/batch`, `POST /api/v1/reservations/{id}/cancel`.
- `POST /api/v1/slots`, `POST /api/v1/allocations/run`.
- `POST /api/v1/sessions/check-in/{reservation_id}`, `POST /api/v1/sessions/{session_id}/check-out`.
- Thời gian gửi theo ISO-8601; mọi API nghiệp vụ cần token; API quản trị yêu cầu role admin.

## Quy trình Git

```powershell
git fetch origin
git switch -c feature/tv2-user-portal origin/feature/its-parking-demo
# sửa file thuộc ownership, rồi:
git add frontend/src/features/user
git commit -m "feat(user): improve reservation portal"
git push -u origin feature/tv2-user-portal
```

Thay tên branch và đường dẫn theo nhiệm vụ được giao. Sau đó mở PR vào `feature/its-parking-demo`; chỉ tích hợp `main` sau khi nhóm cùng review và chốt demo.

## Kịch bản ráp demo

1. Khởi động PostgreSQL, backend và frontend theo README.
2. Đăng nhập user, tạo lượt; đăng nhập admin, nạp nhiều lượt và chạy thuật toán.
3. Nhận xe, checkout, kiểm tra phí/lịch sử; đăng nhập user xem lịch sử cá nhân.
4. Kiểm thử quyền, xung đột lịch, hết chỗ, hết hạn giữ chỗ, giờ tính phí và giữ lịch sử.
