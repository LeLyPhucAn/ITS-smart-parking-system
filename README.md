# ITS Smart Parking System

Demo web cho đề tài **Phân tích, khảo sát và phát triển ứng dụng quản lý bãi đỗ xe thông minh**. Người dùng gửi yêu cầu đặt chỗ theo thời gian; admin theo dõi sơ đồ bãi, chạy phân bổ, xác nhận xe vào/ra và xem doanh thu demo.

## Kiến trúc
- React + TypeScript + Vite: giao diện quản trị và người dùng (chuyển vai trò để trình diễn).
- FastAPI + SQLAlchemy: API và nghiệp vụ.
- PostgreSQL trong Docker Compose: dữ liệu bãi, vị trí, đăng ký, lượt vào/ra; dữ liệu giữ trong volume.
- Thuật toán xếp: ưu tiên thời gian đến, loại chỗ phù hợp và tránh trùng khoảng thời gian trên một vị trí.

## Chạy thử (Windows PowerShell)
1. Tạo file môi trường: `Copy-Item .env.example .env`.
2. Bật PostgreSQL: `docker compose up -d db`.
3. Backend, tại cửa sổ PowerShell mới:
   ```powershell
   cd backend
   py -3.12 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
   ```
   API docs: http://localhost:8000/docs
4. Frontend, cửa sổ PowerShell khác:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Mở http://localhost:5173.

Nếu chưa dùng Docker, cần có PostgreSQL cục bộ và đặt `DATABASE_URL` trong môi trường trước khi chạy API. Khi API khởi động lần đầu, schema và 36 vị trí cùng 6 đăng ký mẫu được tạo tự động.

## Luồng demo
- Chọn **Đặt chỗ xe**, gửi một yêu cầu; hoặc trên admin bấm **Nạp 10 lượt demo** để tạo batch có thời gian giao nhau.
- Chuyển sang **Điều hành bãi**, bấm **Chạy thuật toán xếp chỗ**.
- Với yêu cầu được xếp, bấm **Nhận xe**; khi xe rời bãi, bấm **Xe ra** ở hoạt động gần đây.
- Phí ra bãi hiện là quy tắc mẫu: 3.000 VND mỗi giờ hoặc phần giờ, tối thiểu 3.000 VND.

Đây là bản demo học thuật: nút đổi vai trò chưa phải xác thực/phân quyền bảo mật; camera/OCR và thanh toán thật chưa tích hợp. Không dùng dữ liệu hoặc mật khẩu mặc định cho môi trường thật.
