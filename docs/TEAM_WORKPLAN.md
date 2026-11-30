# Kế hoạch chia việc nhóm — ITS Smart Parking

## Quy ước kỹ thuật
Repo đã được khởi tạo theo lựa chọn trước đó: React/TypeScript, FastAPI, SQLAlchemy và PostgreSQL qua Docker Compose. Bảng phân công trong ảnh ghi Flask/SQLite cho TV1; phần nghiệp vụ được giữ nguyên, còn framework/database theo baseline để nhóm không phải đổi stack giữa chừng. Nếu giảng viên bắt buộc Flask/SQLite, cần thống nhất chuyển stack trước khi từng thành viên code.

Nhánh tích hợp: `feature/its-parking-demo`. Không commit trực tiếp lên `main`.

## Thành viên và ownership

### TV1 — Lê Lý Phúc An: core backend, dữ liệu, auth
- Thư mục: `backend/app/core/`, `backend/app/db/`, `backend/app/models/`, `backend/app/schemas/`, `backend/app/api/auth.py`, `backend/app/api/parking.py`.
- Nhiệm vụ: schema/migration, seed idempotent, user/admin demo auth, CRUD bãi/khu/vị trí, validation và API contract.
- Nhánh: `feature/tv1-core-auth-db`.
- Không sửa thuật toán phân bổ hoặc giao diện user/admin.

### TV2 — Trần Quốc Hùng: giao diện người dùng
- Thư mục: `frontend/src/features/user/`, `frontend/src/pages/user/`, `frontend/src/services/userApi.ts`.
- Nhiệm vụ: sơ đồ chỗ trống, gợi ý vị trí, đặt/hủy, lịch sử cá nhân và thanh toán mô phỏng.
- Nhánh: `feature/tv2-user-portal`.
- Dùng API contract đã chốt; không sửa backend models.

### TV3 — Trần Quốc Huy: giao diện quản trị
- Thư mục: `frontend/src/features/admin/`, `frontend/src/pages/admin/`, `frontend/src/services/adminApi.ts`.
- Nhiệm vụ: dashboard, sơ đồ trạng thái, cảnh báo đầy bãi, thống kê lượt xe/doanh thu.
- Nhánh: `feature/tv3-admin-dashboard`.
- Dùng API contract đã chốt; không sửa các trang user.

### TV4 — Nguyễn Khánh Đăng: thuật toán ITS
- Thư mục: `backend/app/algorithms/`, `backend/app/services/allocation.py`, `backend/app/api/allocation.py`.
- Nhiệm vụ: xếp chỗ phù hợp, chống trùng khung giờ, tự hết hạn giữ chỗ, phí linh hoạt, cảnh báo/dự báo lấp đầy; trả lý do khi không xếp được.
- Nhánh: `feature/tv4-allocation-algorithms`.
- Không sửa schema trực tiếp; yêu cầu TV1 bổ sung migration/model khi cần.

### TV5 — Huỳnh Công Tuấn: check-in/out, đối soát và kiểm thử
- Thư mục: `backend/app/services/sessions.py`, `backend/app/api/sessions.py`, `backend/tests/`.
- Nhiệm vụ: vào/ra, tra cứu biển số, lưu lịch sử, tính phí lúc checkout; kiểm thử API và ca biên thuật toán. OCR/camera là adapter tùy chọn, không chặn luồng demo thủ công.
- Nhánh: `feature/tv5-sessions-tests`.
- Không xóa lịch sử khi xe ra; lưu session/payment riêng.

## Hợp đồng API tối thiểu
- `GET /api/v1/dashboard`: KPI, cảnh báo, doanh thu.
- `GET /api/v1/slots`: sơ đồ và tình trạng chỗ.
- `POST /api/v1/reservations` và `POST /api/v1/reservations/batch`: tạo lượt.
- `POST /api/v1/allocations/run`: chạy phân bổ; trả số lượt được xếp/chờ và lý do.
- `POST /api/v1/sessions/check-in/{reservation_id}` và `POST /api/v1/sessions/{session_id}/check-out`.
- Mọi thời gian ISO-8601 có múi giờ; trạng thái dùng enum thống nhất; biển số chuẩn hóa trước khi tra cứu.

## Thứ tự tích hợp trong ngày
1. TV1 chốt models/schema/API response và seed demo.
2. TV4 + TV5 làm service độc lập theo model/contract; mở PR vào nhánh tích hợp.
3. TV2 + TV3 làm hai vùng UI độc lập, gọi API qua service riêng.
4. Tích hợp theo thứ tự: core → allocation/sessions → user/admin UI.
5. Chạy checklist cuối: đăng nhập, đặt nhiều lượt, phân bổ không xung đột, vào/ra, phí/lịch sử, hết chỗ, quyền admin/user; chốt README và kịch bản demo.

## Git workflow
Tạo nhánh từ baseline, commit nhỏ theo module, push nhánh riêng rồi mở PR vào `feature/its-parking-demo`. Không merge vào `main` trước khi nhóm review và chạy demo chung.

```powershell
git fetch origin
git switch -c feature/tv2-user-portal origin/feature/its-parking-demo
# sửa đúng ownership, sau đó:
git add frontend/src/features/user frontend/src/pages/user frontend/src/services/userApi.ts
git commit -m "feat(user): add parking reservation portal"
git push -u origin feature/tv2-user-portal
```
