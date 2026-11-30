# Rà soát source tham khảo: parking-ticket-management-group

## Những ý tưởng có thể kế thừa
- Tách nhận diện biển số/OCR thành module riêng, trả về biển số chuẩn hóa, confidence và vùng crop; UI không gọi model trực tiếp.
- Luồng nhân viên xác nhận xe vào/ra sau khi nhận diện; cho phép nhập/sửa biển số thủ công khi OCR sai.
- Giữ ảnh vào/ra làm bằng chứng, tra cứu phương tiện đang gửi và hiển thị thời điểm vào.
- Cho phép chạy video mẫu khi demo không có camera; adapter camera/IP camera có thể bổ sung sau.
- Có sơ đồ use-case, activity và sequence làm tham khảo cho tài liệu nhóm.

## Hạn chế trong source cần tránh
- Dữ liệu trạng thái nằm trong thư mục theo biển số và JSON thay vì database giao dịch; không hỗ trợ nhiều cổng/người dùng đồng thời.
- Checkout xóa cả thư mục xe nên làm mất lịch sử và ảnh đối chứng.
- Phí được xác định theo giờ vào bãi (ngày/đêm), không tính thời lượng hoặc chính sách giá theo lượt; nhóm cần lưu entry/exit và payment riêng.
- UI, đọc video, OCR và nghiệp vụ check-in/out tập trung trong `main.py`, khó chia người làm song song.
- Nhận diện nhiều biển số trong cùng frame chỉ giữ một biến `digit_out`; cần định danh từng detection và không tự động kết luận khi confidence thấp.
- Không có xác thực nhân viên/admin, kiểm soát quyền, migration database hay bộ kiểm thử chức năng.
- README cảnh báo thứ tự import ONNX/PyTorch/PyQt trên Windows; khi tích hợp OCR vào web nên chạy inference trong service riêng, tránh nạp model vào tiến trình UI.

## Cách chuyển ý tưởng sang ITS web
Luồng camera/OCR chỉ là nguồn tạo gợi ý biển số. Backend vẫn phải kiểm tra reservation/session trong database, cho nhân viên xác nhận, ghi audit và tạo session/payment bền vững. Mất camera hoặc OCR sai không được làm mất khả năng check-in/out thủ công.
