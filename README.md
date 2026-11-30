# ITS Smart Parking System (Parkwise)

Ứng dụng web mô phỏng và báo cáo tiểu luận đề tài **"Khảo sát và phát triển ứng dụng quản lý bãi đỗ xe thông minh"**.

- **Học phần:** Chuyên đề Hệ thống Giao thông Thông minh (ITS)
- **Trường:** ĐH Giao thông Vận tải TP. Hồ Chí Minh (UTH)
- **Giảng viên hướng dẫn:** ThS. Vũ Đình Long
- **Nhóm thực hiện:** Nhóm Phúc An (5 thành viên)
- **Kho lưu trữ:** https://github.com/LeLyPhucAn/ITS-smart-parking-system.git

---

## 1. Tổng quan đề tài tiểu luận

Hệ thống số hóa quy trình vận hành bãi đỗ xe quy mô vừa và nhỏ theo kiến trúc 3 tầng (**React/TypeScript — FastAPI — SQLite**), mô phỏng bãi đỗ **36 vị trí** chia làm 2 khu vực (**Khu A:** 24 ô, **Khu B:** 12 ô; gồm ô tiêu chuẩn, sạc xe điện EV và ưu tiên) cho 2 vai trò **Khách hàng** và **Quản trị viên**.

### Chức năng & 4 Thuật toán ITS cốt lõi
- **Phân bổ vị trí tối ưu & chống trùng lịch:** Thuật toán Greedy Best-Fit kết hợp FCFS ưu tiên đúng loại xe/vị trí, không cấp trùng khung giờ và chuyển vào danh sách chờ (`waitlisted`) khi hết chỗ.
- **Tự hủy đặt chỗ quá hạn (TTL):** Tự động hủy lượt đã xếp chỗ nếu quá **15 phút** kể từ giờ dự kiến vào mà xe chưa check-in.
- **Tính phí linh hoạt theo khung giờ:** Làm tròn theo từng block giờ bắt đầu (tối thiểu 1 giờ), ban ngày (06:00–17:59) **3.000 VNĐ/giờ**, ban đêm (18:00–05:59) **5.000 VNĐ/giờ**.
- **Giám sát & dự báo công suất 2 giờ:** Theo dõi tỷ lệ lấp đầy tức thời, dự báo đỉnh công suất trong 2 giờ tới bằng Sweep-line và phát cảnh báo ở ngưỡng **80%** (`warning`) / **95%** (`critical`).
- **Luồng nghiệp vụ hoàn chỉnh:** Đăng nhập 2 cổng, đăng ký/khôi phục mật khẩu, bản đồ trạng thái 3 màu, vé QR điện tử, mô phỏng Camera ANPR / Webcam OCR (`Tesseract.js`), check-in/check-out, biên nhận thanh toán và thống kê doanh thu.

---

## 2. Phân công công việc & Nhánh Git (Nhóm Phúc An)

| STT | Thành viên | MSSV | Nhánh Git | Phần Mã nguồn (Code) | Phần Tiểu luận (Word) |
|---|---|---|---|---|---|
| 1 | **Lê Lý Phúc An** *(Nhóm trưởng)* | `080206002048` | `feature/tv1-core-auth-db` | Dựng khung nền FastAPI + SQLAlchemy, thiết kế CSDL SQLite 5 bảng (`parking.db`), dữ liệu mẫu (`seed`) và ghép nhánh GitHub. | Project Charter, WBS, README, 6 TLTK; Chương 1, 2, 3 (3.2 CSDL & ERD), Chương 6 & biên tập báo cáo. |
| 2 | **Trần Quốc Hùng** | `051206008399` | `feature/tv2-user-portal` | Giao diện Cổng Khách hàng (`LoginPage`, `UserPortal`): đăng nhập/đăng ký, bản đồ 36 ô, đặt/hủy chỗ, vé QR, dự tính phí & biên nhận. | Khảo sát 4 quy trình bãi xe; Chương 3 (3.4 User UI) & Chương 4 (triển khai Cổng Khách hàng). |
| 3 | **Trần Quốc Huy** | `080206002235` | `feature/tv3-admin-dashboard` | Giao diện Quản trị (`AdminDashboard`, `CameraSimulation`): KPI, sơ đồ màu, cảnh báo 2 giờ, Camera ANPR/OCR & doanh thu. | Chương 3 (3.4 Admin UI), Chương 4 (Trung tâm điều hành & Camera), kịch bản demo & ôn vấn đáp. |
| 4 | **Nguyễn Khánh Đăng** | `080206013032` | `feature/tv4-allocation-algorithms` | Bộ 4 thuật toán ITS (`parking_allocator.py`, `expiration.py`, `pricing.py`, `capacity.py`, `allocation.py`). | Phân tích yêu cầu, Use Case, Activity Diagram; Chương 3 (3.1, 3.3 Thuật toán ITS) & Chương 4. |
| 5 | **Huỳnh Công Tuấn** | `052206006188` | `feature/tv5-sessions-tests` | Nghiệp vụ xe vào/ra (`sessions.py`), lưu thanh toán và bộ 10 kịch bản kiểm thử tự động (`tests/test_parking_rules.py`). | Lập kịch bản kiểm thử; Chương 5 (Kiểm thử, đánh giá thuật toán ITS & đối chiếu KPIs). |

Chi tiết phân vùng file và quy trình Git Flow xem tại [docs/TEAM_WORKPLAN.md](docs/TEAM_WORKPLAN.md) và đánh giá nguồn tham khảo tại [docs/REFERENCE_REVIEW.md](docs/REFERENCE_REVIEW.md).

---

## 3. Công nghệ & Cấu trúc thư mục

- **Frontend:** React 19, TypeScript, Vite 7, Lucide Icons, Tesseract.js (`frontend/`)
- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2.0, Pydantic (`backend/`)
- **Cơ sở dữ liệu:** SQLite (`parking.db` gồm 5 bảng: `users`, `parking_slots`, `reservations`, `parking_sessions`, `payments`)

```text
├── backend/
│   ├── app/
│   │   ├── main.py             # Khởi tạo FastAPI, lifespan create_all & seed 36 vị trí
│   │   ├── db/                 # Kết nối SQLite (PRAGMA foreign_keys=ON) & UTCDateTime
│   │   ├── models/             # 5 bảng ORM (User, Slot, Reservation, ParkingSession, Payment)
│   │   ├── schemas/            # Ràng buộc dữ liệu đầu vào Pydantic
│   │   ├── core/               # Bảo mật PBKDF2-HMAC-SHA256 & HMAC Token
│   │   ├── algorithms/         # Thuật toán Best-Fit xếp chỗ & tự hủy quá hạn 15 phút
│   │   ├── services/           # Tính phí ngày/đêm & dự báo công suất 2 giờ
│   │   └── api/                # REST API: auth, dashboard, reservations, allocation, sessions
│   └── tests/                  # Bộ 10 unit test (TC-01 -> TC-10)
├── frontend/src/
│   ├── pages/                  # LoginPage.tsx, ProfileSettings.tsx
│   ├── features/user/          # UserPortal.tsx (Cổng Khách hàng)
│   ├── features/admin/         # AdminDashboard.tsx, CameraSimulation.tsx (Cổng Quản trị)
│   └── services/api.ts         # Kết nối REST API & quản lý phiên
└── docs/                       # TEAM_WORKPLAN.md, REFERENCE_REVIEW.md
```

---

## 4. Hướng dẫn chạy thử & kiểm thử (Windows PowerShell)

1. **Khởi chạy Backend (Terminal 1 tại thư mục gốc repo):**
   ```powershell
   cd backend
   py -3.12 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
   ```
   - API Docs (Swagger): http://localhost:8000/docs | Health: http://localhost:8000/api/v1/health
   - *(Mặc định chạy SQLite `parking.db` không cần Docker; chỉ copy `.env.example` sang `.env` nếu muốn đổi chuỗi `DATABASE_URL`.)*

2. **Khởi chạy Frontend (Terminal 2 tại thư mục gốc repo):**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   - *(Nếu PowerShell chặn `npm.ps1`, dùng `npm.cmd install` và `npm.cmd run dev`.)*
   - Truy cập ứng dụng tại: **http://localhost:5173**

3. **Chạy bộ 10 kiểm thử tự động (`unittest`):**
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m unittest discover -s tests -v
   ```

### Tài khoản demo & Kịch bản trình diễn nhanh

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Quản trị viên | `admin@example.com` | `admin123` |
| Khách hàng | `user@example.com` | `user123` |

1. Đăng nhập **Cổng Khách hàng** → xem bản đồ 36 vị trí, ước tính phí và gửi yêu cầu đặt chỗ để nhận vé QR.
2. Đăng nhập **Cổng Quản trị** → bấm **Nạp 10 lượt demo** → bấm **Chạy xếp chỗ** để kiểm chứng thuật toán phân bổ & cảnh báo tải.
3. Thực hiện **Nhận xe** (nút trên bảng hoặc quét **Camera 1 ANPR/OCR**) → **Xe ra** để tính phí, lưu biên nhận vào `payments` và cập nhật **Doanh thu hôm nay**.
4. Đăng nhập lại **Cổng Khách hàng** → xem trạng thái vé và biên nhận trong **Lịch sử vào/ra & Hóa đơn**.

---

## 5. Tài liệu tham khảo chính & Giới hạn đề tài

- **Tài liệu tham khảo:** Văn Hồng Tấn (2006) *Bài giảng ITS (UTH)*; T. Lin et al. (2017) *A Survey of Smart Parking Solutions* (IEEE TITS); Đinh Văn Hiệp (2017) *Quản lý nhu cầu đỗ xe đô thị*; Vũ Anh Tuấn & Hoàng Thùy Linh (2023); Phạm Thành Nam et al. (2021); FHWA (2006) *Traffic Detector Handbook*.
- **Giới hạn bản demo:** Đây là ứng dụng mô phỏng học thuật chạy cục bộ trên SQLite; chưa kết nối cảm biến IoT, barrier vật lý hay cổng thanh toán ngân hàng thật.
