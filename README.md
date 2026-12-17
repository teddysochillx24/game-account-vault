# Kho Acc Game iOS (v1.1.0)

Ứng dụng iOS lưu trữ nội bộ cá nhân quản lý các tài khoản game đã thu từ khách, tối ưu chuyên biệt cho **Liên Quân Mobile** và **Free Fire**.

## Các nâng cấp trong phiên bản v1.1.0
1. **Phân luồng thẳng 2 tựa game ngay từ đầu:**
   - Tách riêng 2 kho **Liên Quân Mobile** và **Free Fire** (bỏ hoàn toàn ô nhập tên game thủ công).
   - Chuyển đổi 1 chạm giữa 2 kho ngay trên thanh tiêu đề.
2. **Số thứ tự (STT) tùy chọn & Sắp xếp Thấp → Cao:**
   - Người dùng tự nhập **STT** cho từng tài khoản (có nút gợi ý nhanh số tiếp theo + cảnh báo nếu trùng STT trong cùng 1 game).
   - Mặc định sắp xếp từ **Thấp nhất → Cao nhất** (`STT: Thấp → Cao`) và tìm kiếm trực tiếp theo STT (ví dụ `#15` hoặc `15`).
3. **Đăng nhập Google (Supabase - Giai đoạn thử nghiệm miễn phí 100%):**
   - Có thể **Bỏ qua** để dùng chế độ Offline trước, đăng nhập Google bất cứ lúc nào trong **Cài đặt**.
   - Khi đã đăng nhập Google, toàn bộ kho tài khoản được **mã hóa đầu cuối AES-256-GCM** và tự động đồng bộ ngầm lên Cloud.
4. **Thông báo cập nhật phiên bản & Tự động sao lưu không cần hỏi:**
   - Tự phát hiện khi có phiên bản mới (hỗ trợ cả **Cập nhật nền OTA** và **Tải lại file `.ipa`**).
   - **Bảo vệ quyền lợi người dùng:** Tự động sao lưu ngầm liên tục (5 mốc gần nhất trên máy + Google Cloud) và **tự động sao lưu ngay tức khắc mà không cần hỏi** trước mọi thao tác cập nhật.
5. **Tùy biến 6 mẫu Icon ứng dụng ngoài màn hình chính iPhone:**
   - `Mặc định` (Khiên Xanh), `Liên Quân`, `Free Fire`, `Gold VIP`, `Tối giản`, và `Ngụy trang` (Máy Tính).
   - *(Lưu ý khi ký ESign / Feather: Không tích vào mục xóa Alternate Icons để giữ trọn bộ 6 biểu tượng).*

---

## Hướng dẫn bật cổng Đăng nhập Google + Supabase Cloud miễn phí (Chỉ 2 phút)
1. Vào [supabase.com](https://supabase.com) tạo 1 Project miễn phí.
2. Mở mục **SQL Editor** trên Supabase, dán toàn bộ nội dung file `supabase-setup.sql` vào và bấm **Run**.
3. Vào **Authentication -> URL Configuration -> Redirect URLs**, thêm dòng:
   ```text
   khoaccgame://auth/callback
   ```
   Và bật nhà cung cấp **Google** trong **Authentication -> Providers -> Google**.
4. Mở ứng dụng **Kho Acc Game** trên iPhone -> vào **Đăng nhập Google -> Thiết lập cổng Supabase Cloud**, dán **Project URL** và **Anon Key** vào là dùng vĩnh viễn không cần cài lại `.ipa`!
