# ITS Smart Parking System

Ứng dụng web demo cho đề tài **Khảo sát và phát triển ứng dụng quản lý bãi đỗ xe thông minh** (Môn Chuyên đề Hệ thống Giao thông Thông minh — Nhóm Phúc An).

## Kiến trúc & Công nghệ

- **Frontend:** React, TypeScript, Vite (`frontend/src/pages/`, `frontend/src/features/user/`, `frontend/src/features/admin/`).
- **Backend:** FastAPI, SQLAlchemy (`backend/app/api/`, `backend/app/models/`, `backend/app/schemas/`, `backend/app/algorithms/`, `backend/app/services/`).
- **Database:** SQLite (`parking.db`, lưu cục bộ — không cần cài dịch vụ CSDL ngoài).

## Chạy cục bộ (Windows PowerShell)

Mở terminal tại thư mục gốc của repo.

1. Tạo file biến môi trường:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Khởi chạy Backend (terminal 1):

   ```powershell
   cd backend
   py -3.12 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
   ```

   - Health check: http://localhost:8000/api/v1/health
   - API docs (Swagger): http://localhost:8000/docs

3. Khởi chạy Frontend (terminal 2):

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   *(Nếu Windows PowerShell báo chặn `npm.ps1`, dùng `npm.cmd install` và `npm.cmd run dev`.)*

   - Mở trình duyệt tại http://localhost:5173

4. Chạy kiểm thử đơn vị (từ thư mục `backend`):

   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m unittest discover -s tests -v
   ```

## Tài khoản demo (sau khi tích hợp module Auth & Seed của TV1)

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Admin | `admin@parkwise.demo` | `admin123` |
| Người dùng | `user@parkwise.demo` | `user123` |

## Quy trình làm việc nhóm (Git Flow)

- Nhánh `main`: chỉ giữ khung nền ban đầu và bản chạy hoàn chỉnh sau khi chốt demo.
- Nhánh `develop`: nhánh tích hợp chung cho cả nhóm.
- Mỗi thành viên tạo nhánh riêng từ `develop`, chỉ sửa các file thuộc phạm vi phân công trong [docs/TEAM_WORKPLAN.md](docs/TEAM_WORKPLAN.md), rồi mở Pull Request vào `develop`.

```powershell
git fetch origin
git checkout develop
git pull origin develop
git checkout -b feature/tvX-ten-module
```

## Giới hạn bản demo

Đây là sản phẩm học thuật chạy cục bộ với dữ liệu mô phỏng trên SQLite. Camera/OCR nhận diện biển số, cảm biến phần cứng và cổng thanh toán ngân hàng thật chưa tích hợp.
