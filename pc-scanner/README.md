# PC iPhone USB Scanner & Bộ Ghép Ảnh Liên Quân 4K

Bộ công cụ Python chạy trên **PC / Laptop (Windows hoặc macOS)** kết hợp với **1 iPhone phụ cắm cáp USB** để đăng nhập Liên Quân Mobile, tự động quét toàn bộ trang phục (tự động loại bỏ bậc A, ưu tiên **EVO → 3S → Anime → 2S → S**), xuất file **JSON** (nhập 1 chạm vào app **Kho Acc Liên Quân**) và ghép sẵn **ảnh Full Acc 4K** giống mẫu shop chuyên nghiệp.

---

## 1. Cài đặt 1 lần trên PC / Laptop

Yêu cầu **Python 3.10+** trên Windows hoặc macOS:

```bash
cd pc-scanner
pip install -r requirements.txt
```

## 2. Tải toàn bộ tài nguyên offline (Bắt buộc chạy 1 lần trước khi ghép)

Lệnh dưới sẽ tải sẵn toàn bộ ảnh bìa skin (bậc S trở lên, bỏ bậc A) và nhãn khung bậc chính thức từ Garena CDN về `pc-scanner/resources/`:

```bash
python download_resources.py
```

---

## 3. Cách sử dụng (3 chế độ linh hoạt)

### Chế độ A — Tự động cuộn & chụp trên iPhone phụ qua cáp USB (Không cần Jailbreak)
1. Cài **WebDriverAgent (WDA)** lên iPhone phụ bằng ESign / Feather / Sideloadly (giống cách cài app Kho Acc).
2. Cắm iPhone phụ vào PC qua cáp USB và mở cầu nối cổng `8100`:
   ```bash
   pymobiledevice3 usbmux forward 8100 8100
   ```
3. Chạy tool quét tự động:
   ```bash
   python iphone_scanner.py --mode wda --code "Mã 541" --vip 9 --heroes 126 --total-skins 369 --matches 4541 --winrate "52.3%" --watermark "Shop Liên Quân"
   ```
   - Đăng nhập acc trên iPhone phụ (nếu dính Captcha thì vuốt tay 2 giây) → Mở **Thông tin kiện tướng** → nhấn `Enter`.
   - Mở **Kho Trang Phục** → nhấn `Enter` → Tool tự cuộn từ đầu đến cuối, tự dừng khi chạm đáy, tự OCR nhận diện toàn bộ skin và xuất:
     - `output/scan_Ma_541.json` (gửi sang iPhone chính để nhập vào mục **Ghép Ảnh Skin** trong app nếu muốn chỉnh thêm Nút bấm / Hạ gục).
     - `output/collage_Ma_541.jpg` (ảnh ghép hoàn chỉnh 4K).

### Chế độ B — Quay màn hình iPhone 30 giây (Không cần cài WDA)
1. Trên iPhone phụ bật **Quay màn hình**, mở **Thông tin kiện tướng** rồi vào **Kho Trang Phục** vuốt nhanh từ trên xuống dưới (tầm 20–30 giây).
2. Chép file video (`.mp4` / `.mov`) sang PC và chạy:
   ```bash
   python iphone_scanner.py --mode video --input ./quay_acc_541.mov --code "Mã 541" --vip 9
   ```

### Chế độ C — Quét từ thư mục ảnh chụp màn hình
```bash
python iphone_scanner.py --mode folder --input ./anh_acc_541 --profile ./profile.jpg --mastery ./thong_thao.jpg --code "Mã 541" --vip 9
```

---

## 4. Chỉ ghép lại ảnh từ JSON đã có
```bash
python collage_generator.py --json output/scan_Ma_541.json --profile profile.jpg --vip vip.jpg --mastery thong_thao.jpg --buttons btn1.jpg btn2.jpg --kills kill1.jpg --out output/collage_final.jpg
```
