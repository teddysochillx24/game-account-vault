#!/usr/bin/env python3
"""
Tool PC Quét Toàn Bộ Acc Liên Quân trên iPhone phụ cắm cáp USB:
- Chế độ 1 (--mode wda): Tự động điều khiển iPhone phụ qua WebDriverAgent (không cần Jailbreak):
  tự mở game -> đợi bạn đăng nhập / xác nhận Captcha -> tự chụp Profile, VIP, Kho Skin (tự cuộn hết),
  Tướng thông thạo -> OCR nhận diện toàn bộ skin -> lọc bỏ bậc A -> xuất JSON + ảnh ghép 4K!
- Chế độ 2 (--mode video): Tách khung hình từ video quay màn hình iPhone 30 giây -> OCR + ghép ảnh 4K.
- Chế độ 3 (--mode folder): Quét hàng loạt ảnh chụp màn hình trong 1 thư mục -> OCR + ghép ảnh 4K.
"""

import argparse
import base64
import json
import re
import time
import unicodedata
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
import requests
from rapidocr_onnxruntime import RapidOCR

from collage_generator import generate_collage
from download_resources import classify_tier, load_catalog


def normalize_vi(text: str) -> str:
    s = unicodedata.normalize("NFD", text or "")
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = s.replace("đ", "d").replace("Đ", "D").lower()
    return re.sub(r"[^a-z0-9\s]", " ", s).strip()


def match_skins_from_lines(lines: List[str], catalog: List[Dict]) -> List[Dict]:
    """Đối chiếu dòng OCR với danh sách chuẩn Liên Quân (chỉ lấy từ bậc S trở lên, bỏ bậc A)."""
    normalized_lines = [normalize_vi(line) for line in lines if len(line.strip()) >= 2]
    joined = "\n".join(normalized_lines)

    # Thêm các cặp dòng liền kề (trường hợp tên tướng & tên skin nằm trên 2 dòng)
    pairs = []
    for i in range(len(normalized_lines) - 1):
        pairs.append(f"{normalized_lines[i]} {normalized_lines[i + 1]}")
    searchable = joined + "\n" + "\n".join(pairs)

    matched: Dict[str, Dict] = {}
    for skin in catalog:
        if classify_tier(skin) == "a_excluded":
            continue
        full_n = normalize_vi(skin.get("name", ""))
        short_n = normalize_vi(skin.get("shortName", ""))
        hero_n = normalize_vi(skin.get("hero", ""))

        if full_n and len(full_n) >= 5 and full_n in searchable:
            matched[skin["id"]] = skin
            continue
        if short_n and len(short_n) >= 7 and short_n in searchable:
            # Kiểm tra thêm tên tướng xuất hiện gần đó hoặc tên skin đủ dài đặc trưng
            if not hero_n or hero_n in searchable or len(short_n) >= 11:
                matched[skin["id"]] = skin
    return list(matched.values())


class WDAClient:
    """Client tối giản điều khiển iPhone phụ qua WebDriverAgent (mặc định http://127.0.0.1:8100)."""

    def __init__(self, base_url: str = "http://127.0.0.1:8100") -> None:
        self.base_url = base_url.rstrip("/")
        self.session_id: Optional[str] = None
        self.width = 390
        self.height = 844

    def connect(self) -> None:
        resp = requests.get(f"{self.base_url}/status", timeout=8)
        resp.raise_for_status()
        s = requests.post(
            f"{self.base_url}/session",
            json={"capabilities": {}},
            timeout=15,
        )
        s.raise_for_status()
        data = s.json()
        self.session_id = data.get("sessionId") or data.get("value", {}).get("sessionId")
        win = requests.get(f"{self.base_url}/session/{self.session_id}/window/size", timeout=8).json()
        val = win.get("value", {})
        self.width = int(val.get("width", 390))
        self.height = int(val.get("height", 844))
        print(f"Đã kết nối WebDriverAgent thành công (màn hình: {self.width}x{self.height})")

    def screenshot(self, save_to: Path) -> Path:
        resp = requests.get(f"{self.base_url}/screenshot", timeout=15).json()
        b64 = resp.get("value", "")
        save_to.parent.mkdir(parents=True, exist_ok=True)
        save_to.write_bytes(base64.b64decode(b64))
        return save_to

    def tap_ratio(self, rx: float, ry: float, wait: float = 1.2) -> None:
        x = int(self.width * rx)
        y = int(self.height * ry)
        requests.post(
            f"{self.base_url}/session/{self.session_id}/wda/tap/0",
            json={"x": x, "y": y},
            timeout=10,
        )
        time.sleep(wait)

    def swipe_ratio(self, x1: float, y1: float, x2: float, y2: float, duration: float = 0.45, wait: float = 0.85) -> None:
        requests.post(
            f"{self.base_url}/session/{self.session_id}/wda/dragfromtoforduration",
            json={
                "fromX": int(self.width * x1),
                "fromY": int(self.height * y1),
                "toX": int(self.width * x2),
                "toY": int(self.height * y2),
                "duration": duration,
            },
            timeout=15,
        )
        time.sleep(wait)


def frames_are_similar(img_a: Path, img_b: Path, threshold: float = 0.985) -> bool:
    a = cv2.imread(str(img_a), cv2.IMREAD_GRAYSCALE)
    b = cv2.imread(str(img_b), cv2.IMREAD_GRAYSCALE)
    if a is None or b is None:
        return False
    a = cv2.resize(a, (160, 90))
    b = cv2.resize(b, (160, 90))
    diff = np.mean(np.abs(a.astype(np.float32) - b.astype(np.float32))) / 255.0
    return (1.0 - diff) >= threshold


def run_wda_capture(wda_url: str, work_dir: Path, max_scrolls: int) -> Tuple[Path, List[Path]]:
    client = WDAClient(wda_url)
    client.connect()

    input("1. Mở Liên Quân Mobile & đăng nhập acc trên iPhone phụ.\n   Mở sẵn màn hình [Thông tin kiện tướng] rồi nhấn ENTER để chụp...")
    profile_path = client.screenshot(work_dir / "profile.png")
    print(f"  -> Đã chụp Thông tin kiện tướng: {profile_path.name}")

    input("2. Bấm vào mục [Trang phục / Kho trang phục] trên iPhone rồi nhấn ENTER để tool TỰ ĐỘNG CUỘN & CHỤP HẾT...")
    skin_frames: List[Path] = []
    for idx in range(1, max_scrolls + 1):
        frame_path = client.screenshot(work_dir / f"skin_{idx:03d}.png")
        if skin_frames and frames_are_similar(skin_frames[-1], frame_path):
            print(f"  -> Đã chạm đáy danh sách ở trang {idx}. Dừng cuộn!")
            frame_path.unlink(missing_ok=True)
            break
        skin_frames.append(frame_path)
        print(f"  -> Đã chụp trang skin #{idx}")
        # Vuốt dọc từ dưới lên trên (màn hình ngang game Liên Quân)
        client.swipe_ratio(0.55, 0.78, 0.55, 0.24, duration=0.4, wait=0.8)

    return profile_path, skin_frames


def extract_video_frames(video_path: Path, work_dir: Path, sample_fps: float = 1.5) -> List[Path]:
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Không thể mở video: {video_path}")
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    step = max(1, int(round(fps / sample_fps)))
    frames: List[Path] = []
    idx = 0
    saved = 0
    work_dir.mkdir(parents=True, exist_ok=True)
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if idx % step == 0:
            out_f = work_dir / f"vframe_{saved:04d}.jpg"
            cv2.imwrite(str(out_f), frame)
            if frames and frames_are_similar(frames[-1], out_f, threshold=0.975):
                out_f.unlink(missing_ok=True)
            else:
                frames.append(out_f)
                saved += 1
        idx += 1
    cap.release()
    print(f"Đã tách {len(frames)} khung hình không trùng từ video {video_path.name}")
    return frames


def ocr_images_to_lines(image_paths: List[Path]) -> List[str]:
    ocr = RapidOCR()
    all_lines: List[str] = []
    for i, p in enumerate(image_paths, 1):
        result, _ = ocr(str(p))
        if result:
            for item in result:
                txt = str(item[1]).strip()
                if txt:
                    all_lines.append(txt)
        if i % 5 == 0 or i == len(image_paths):
            print(f"  [OCR] Đã quét {i}/{len(image_paths)} ảnh ({len(all_lines)} dòng chữ)")
    return all_lines


def main() -> None:
    parser = argparse.ArgumentParser(description="PC iPhone USB Scanner & Collage Generator cho Liên Quân Mobile")
    parser.add_argument("--mode", choices=["wda", "video", "folder"], required=True, help="Chế độ quét")
    parser.add_argument("--input", default="", help="Đường dẫn video (chế độ video) hoặc thư mục ảnh (chế độ folder)")
    parser.add_argument("--wda-url", default="http://127.0.0.1:8100", help="URL WebDriverAgent (chế độ wda)")
    parser.add_argument("--max-scrolls", type=int, default=45, help="Số lần cuộn tối đa khi quét WDA")
    parser.add_argument("--code", default="Mã 001", help="Mã acc hiển thị trên ảnh ghép")
    parser.add_argument("--vip", default="", help="Cấp VIP (VD: 9)")
    parser.add_argument("--heroes", default="", help="Số tướng")
    parser.add_argument("--total-skins", default="", help="Tổng số skin")
    parser.add_argument("--matches", default="", help="Số trận")
    parser.add_argument("--winrate", default="", help="Tỷ lệ thắng (VD: 52.3%)")
    parser.add_argument("--profile", default="", help="Ảnh Thông tin kiện tướng (tùy chọn ở mode video/folder)")
    parser.add_argument("--mastery", default="", help="Ảnh hàng Tướng thông thạo (tùy chọn)")
    parser.add_argument("--watermark", default="", help="Chữ đóng dấu shop")
    parser.add_argument("--out-dir", default="output", help="Thư mục lưu kết quả JSON & ảnh ghép")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    work_dir = out_dir / "frames"
    work_dir.mkdir(parents=True, exist_ok=True)

    profile_path: Optional[str] = args.profile or None
    images_to_ocr: List[Path] = []

    if args.mode == "wda":
        p_path, images_to_ocr = run_wda_capture(args.wda_url, work_dir, args.max_scrolls)
        profile_path = str(p_path)
    elif args.mode == "video":
        if not args.input:
            raise SystemExit("Cần truyền --input <đường_dẫn_video.mp4/.mov>")
        images_to_ocr = extract_video_frames(Path(args.input), work_dir)
        if not profile_path and images_to_ocr:
            profile_path = str(images_to_ocr[0])
    else:
        if not args.input:
            raise SystemExit("Cần truyền --input <thư_mục_ảnh>")
        folder = Path(args.input)
        images_to_ocr = sorted(
            [p for p in folder.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")]
        )
        print(f"Tìm thấy {len(images_to_ocr)} ảnh trong {folder}")

    if not images_to_ocr:
        raise SystemExit("Không có ảnh nào để quét!")

    catalog = load_catalog()
    print("Đang chạy OCR nhận diện toàn bộ trang phục...")
    lines = ocr_images_to_lines(images_to_ocr)
    matched_skins = match_skins_from_lines(lines, catalog)
    print(f"Nhận diện xong: {len(matched_skins)} skin hợp lệ (đã tự động loại bỏ bậc A)")

    safe_code = re.sub(r"[^a-zA-Z0-9_-]", "_", args.code) or "acc"
    scan_json = {
        "accountCode": args.code,
        "vipLevel": args.vip,
        "heroCount": args.heroes,
        "skinCount": args.total_skins or str(len(matched_skins)),
        "matchCount": args.matches,
        "winRate": args.winrate,
        "reputation": "100",
        "skinIds": [s["id"] for s in matched_skins],
        "skinNames": [s["name"] for s in matched_skins],
    }

    json_path = out_dir / f"scan_{safe_code}.json"
    json_path.write_text(json.dumps(scan_json, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Đã xuất JSON (nhập trực tiếp vào app Kho Acc): {json_path}")

    collage_path = out_dir / f"collage_{safe_code}.jpg"
    generate_collage(
        scan_data=scan_json,
        out_path=collage_path,
        profile_path=profile_path,
        mastery_path=args.mastery or None,
        watermark=args.watermark,
    )


if __name__ == "__main__":
    main()
