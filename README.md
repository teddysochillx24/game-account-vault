# Kho Acc Liên Quân iOS (v1.7.0)

Ứng dụng iOS lưu trữ nội bộ cá nhân quản lý kho tài khoản **Liên Quân Mobile**, danh sách **Số điện thoại (SIM)**, **Web Check Skin Liên Quân** và **Bộ Ghép Ảnh Skin Full Acc 4K** tích hợp sẵn (kèm bộ Tool PC quét tự động qua iPhone phụ cắm cáp USB).

## Các tính năng chính (v1.7.0)
1. **Chuyên biệt 100% cho Liên Quân Mobile & Thư viện Ảnh Acc:**
   - Quản lý Mã Acc (STT + nhãn phụ), Tài khoản / Mật khẩu, SĐT + ngày đổi số + chủ SIM, Khách đang góp, Gmail đợi xóa, và mã **2FA TOTP 6 số** thời gian thực.
   - **Ảnh Acc**: tải nhiều ảnh chụp tài khoản từ thư viện iPhone, lưu bền vững trên máy, xem lưới ảnh, phóng to toàn màn hình (chuyển ảnh trước/sau) và xóa nhanh.
   - Hỗ trợ **Dán nhanh (Smart Paste)**, **Nhập nhiều Acc hàng loạt** (mẫu 5 dòng chống trùng STT) và đồng bộ 2 chiều qua **Excel (.xlsx) / Google Sheets**.
2. **Ghép Ảnh Skin Liên Quân Full Acc 4K & Tool PC iPhone USB Scanner (Mới v1.7.0):**
   - **Gói Tài Nguyên Offline**: tải 1 lần toàn bộ ảnh bìa skin Liên Quân (từ bậc S trở lên, tự bỏ bậc A) + khung & nhãn bậc chính thức từ Garena CDN về bộ nhớ máy, hỗ trợ cập nhật skin mới từ GitHub.
   - **Bố cục ghép ảnh 4 tầng chuẩn shop**: Banner *Thông tin kiện tướng* + ghép nổi *VIP & Giấy vẽ bùa* → Dải *Mã Acc + VIP + Nút bấm + Thông báo hạ gục* → Lưới trang phục ưu tiên **EVO → 3S (Tối Thượng / Tuyệt Sắc / Hữu Hạn) → Anime/Collab → 2S → S** (loại bỏ hoàn toàn bậc A) + ô thống kê nhanh → Dải *Tướng thông thạo* dưới cùng.
   - **Xuất & Lưu 1 chạm**: gắn thẳng ảnh ghép vào mục **Ảnh Acc** của tài khoản trong Kho Acc, chia sẻ/lưu vào thư viện ảnh, hoặc copy sẵn **Caption đăng bán acc**.
   - **Tool PC (`pc-scanner/`) cho iPhone phụ cắm cáp USB**: hỗ trợ 3 chế độ (`wda` tự động cuộn & chụp trên iPhone không cần Jailbreak, `video` quét từ video quay màn hình 30s, `folder` quét thư mục ảnh) → tự OCR nhận diện skin, xuất file JSON (nhập vào app) và ghép sẵn ảnh 4K bằng Python Pillow. Xem chi tiết tại `pc-scanner/README.md`.
3. **Tự động hóa kiểm tra & gia hạn Số điện thoại (Kho SIM):**
   - Giới hạn rõ ràng trong **Kho SIM** (tối đa 3 acc/SIM: `< 3` xanh lá, `= 3` đỏ), không tự trộn số khách từ Kho Acc.
   - Chế độ **Check nối tiếp trên Garena Recovery**: tự điền SĐT (+84), tự tách & đếm chính xác số lượng tài khoản ẩn sao trong ngoặc `(...)` (VD: `(ch*****33, To*****67, Th*****97)` → 3 acc, `(tu*****08, Ua*****71)` → 2 acc), tự lưu dấu thời gian kiểm tra (`lastCheckedAt`) và tự động chuyển sang SIM tiếp theo.
   - **Cảnh báo & Thông báo 3 ngày cuối + Gia hạn nạp tiền (+30 ngày)**: tự lập lịch thông báo cục bộ iOS lúc 09:00 sáng trong 3 ngày cuối trước khi SIM hết hạn (`còn 3, 2, 1 ngày & hôm nay`), hiện banner cảnh báo đỏ ngoài sảnh chính; bấm 1 chạm **Đã nạp tiền (+30 ngày)** để tự động cộng thêm 30 ngày vào hạn SIM, gắn nhãn `Đã nạp DD/MM` và đặt lại lịch thông báo mới.
4. **Đồng bộ 2 thiết bị không cần Google (AES-256-GCM E2EE):**
   - **Mã Đồng Bộ (Sync Key)**: tạo 1 mã bí mật `KAG-XXXX-XXXX-XXXX-XXXX` trên máy 1 và dán vào máy 2 — không cần đăng ký tài khoản, đồng bộ cả **Kho Acc + Kho SIM**.
   - **Email & Mật khẩu**: đăng nhập trực tiếp qua Supabase Auth mà không cần Google OAuth.
5. **Web Check Skin Liên Quân tích hợp sẵn trong app:**
   - Không cần trang web ngoài: quét hàng loạt tối đa **60 ảnh chụp màn hình game** (OCR Apple Vision), tự khớp mờ tên bị cắt `...`, hỗ trợ từ điển viết tắt Liên Quân (`Nak vệ thần`, `Tulen gojo`...), đối chiếu thiếu/đủ tổng skin, hiển thị **Trang Web Check HTML 3 cột** trực quan ngay trong app và hỗ trợ **Xuất HTML / Copy gửi khách**.
6. **Tùy biến 5 mẫu Icon ứng dụng & Bảo mật nội bộ:**
   - `Mặc định`, `Liên Quân`, `Gold VIP`, `Tối giản`, `Ngụy trang` (đồng bộ nhất quán cả ngoài màn hình chính lẫn trong ứng dụng).
   - Khóa Face ID / Mã PIN, màn chắn đa nhiệm và tự động sao lưu ngầm 5 mốc gần nhất.

---

## Hướng dẫn bật cổng Đồng bộ 2 thiết bị trên Supabase (Miễn phí 100%)
1. Tạo 1 Project miễn phí tại [supabase.com](https://supabase.com).
2. Mở **SQL Editor**, dán toàn bộ nội dung file `supabase-setup.sql` vào và bấm **Run** (tạo sẵn cả bảng `sync_rooms` cho Mã Đồng Bộ và `user_vaults` cho Email/Mật khẩu).
3. Mở app -> vào **Đồng bộ 2 thiết bị -> Thiết lập cổng Supabase Cloud**, dán **Project URL** và **Anon Key** là dùng ngay!
