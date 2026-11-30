# ITS Smart Parking System

Demo web cho đề tài **Phân tích, khảo sát và phát triển ứng dụng quản lý bãi đỗ xe thông minh**. Người dùng đăng nhập để gửi yêu cầu giữ chỗ; quản trị viên theo dõi bãi, phân bổ vị trí, xác nhận xe vào/ra và xem doanh thu mô phỏng.

## Tính năng demo

- Đăng nhập hai vai trò: admin và người dùng; API kiểm tra quyền theo token.
- Người dùng gửi/hủy lượt đỗ, xem sơ đồ tình trạng chỗ, lịch sử đặt và lịch sử vào/ra.
- Admin xem KPI, sơ đồ theo khu, cảnh báo sức chứa/dự báo 2 giờ, tra cứu biển số, thêm vị trí, nạp lượt mô phỏng, chạy phân bổ và xác nhận check-in/check-out.
- Checkout giữ lịch sử, tạo thanh toán mô phỏng và tính phí theo từng giờ bắt đầu (ban ngày 3.000₫, ban đêm 5.000₫; tối thiểu một giờ).
- Dữ liệu PostgreSQL được giữ trong Docker volume; lần chạy đầu tự tạo schema và dữ liệu mẫu.

## Công nghệ và cấu trúc

- Frontend: React, TypeScript, Vite (`frontend/src/features/user`, `frontend/src/features/admin`).
- Backend: FastAPI, SQLAlchemy (`backend/app/api` hiện được gom trong `main.py`; models, schemas, db, auth helpers và thuật toán đã tách module).
- Database: PostgreSQL qua Docker Compose.
- Tham khảo quy trình camera/OCR từ source nhóm khác, nhưng camera, OCR và cổng thanh toán thật chưa tích hợp; demo check-in/out thao tác thủ công.

## Chạy trên Windows PowerShell

Mở terminal tại thư mục repo.

1. Tạo cấu hình môi trường và khởi động PostgreSQL:

   ```powershell
   Copy-Item .env.example .env
   docker compose up -d db
   ```

   DB trong container nghe cổng 5432; máy host kết nối qua cổng **5433** để tránh đụng PostgreSQL cài sẵn.

2. Backend, mở terminal riêng:

   ```powershell
   cd backend
   py -V:Astral/CPython3.12.15 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
   ```

   Nếu Python Launcher của bạn chỉ nhận `py -3.12`, dùng lệnh đó thay cho dòng tạo venv. API docs: http://localhost:8000/docs

3. Frontend, mở terminal khác:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Mở http://localhost:5173.

## Tài khoản demo

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Admin | `admin@parkwise.demo` | `admin123` |
| Người dùng | `user@parkwise.demo` | `user123` |

## Kịch bản trình diễn

1. Đăng nhập tài khoản người dùng, tạo một yêu cầu đặt chỗ.
2. Đăng xuất, vào bằng admin; có thể bấm **Nạp 10 lượt demo** để minh họa nhiều yêu cầu giao nhau.
3. Bấm **Chạy xếp chỗ**. Thuật toán ưu tiên loại chỗ phù hợp, không phân bổ trùng vị trí trong các khoảng giờ chồng lấn; trường hợp hết chỗ được đưa vào danh sách chờ.
4. Bấm **Nhận xe** cho yêu cầu đã xếp, rồi **Xe ra** ở danh sách xe đang gửi. Phí và lịch sử thanh toán được lưu trong database.
5. Đăng nhập lại người dùng để xem trạng thái và lịch sử cá nhân.

## Chia module cho nhóm

Xem [docs/TEAM_WORKPLAN.md](docs/TEAM_WORKPLAN.md) để biết ownership từng thành viên và branch. Mỗi người làm trong thư mục được giao, commit lên branch thành viên, rồi mở PR vào `feature/its-parking-demo`. Không đưa thay đổi lên `main` trước khi nhóm review.

```powershell
git clone --branch feature/tv2-user-portal --single-branch https://github.com/LeLyPhucAn/ITS-smart-parking-system.git
```

Thay `tv2-user-portal` theo branch được giao. Các branch thành viên dùng chung baseline demo, sau đó mỗi người chỉ sửa module thuộc phần mình.

## Giới hạn demo

Đây là bản trình diễn học thuật. Mật khẩu mặc định và `TOKEN_SECRET` trong cấu hình mẫu chỉ dùng local; cần thay trước khi triển khai thật. Chưa có đăng ký tài khoản mới, migration chuyên dụng, camera/OCR, cổng thanh toán thật hoặc triển khai production.
