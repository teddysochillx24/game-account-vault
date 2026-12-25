#!/usr/bin/env python3
"""
Tải trọn bộ tài nguyên ghép ảnh Liên Quân Mobile về máy PC (offline):
- Danh sách toàn bộ trang phục từ src/data/lienquanSkins.json (có tùy chọn --refresh từ GitHub)
- Ảnh bìa toàn bộ skin bậc S / S+ / 2S / Anime / 3S / EVO (tự động bỏ qua bậc A)
- Toàn bộ nhãn & khung bậc chính thức từ Garena CDN
"""

import argparse
import concurrent.futures
import json
import re
from pathlib import Path
from typing import Dict, List, Set

import requests

ROOT_DIR = Path(__file__).resolve().parent
REPO_SKINS_JSON = ROOT_DIR.parent / "src" / "data" / "lienquanSkins.json"
RESOURCES_DIR = ROOT_DIR / "resources"
THUMBS_DIR = RESOURCES_DIR / "thumbs"
LABELS_DIR = RESOURCES_DIR / "labels"
CATALOG_CACHE = RESOURCES_DIR / "skins_catalog.json"


def safe_key(raw: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "_", raw)[-80:]


def label_filename(url: str) -> str:
    clean = url.split("?")[0]
    last = clean.split("/")[-1] or "label.png"
    stem = re.sub(r"\.png$", "", last, flags=re.IGNORECASE)
    return safe_key(stem) + ".png"


def classify_tier(skin: Dict) -> str:
    sub = (skin.get("subLabel") or "").strip().lower()
    name = (skin.get("name") or "").strip().lower()
    icon = (skin.get("rarityIcon") or "").strip().lower()
    tier = (skin.get("tier") or "").strip().lower()

    if sub in ("a", "b", "bậc a") or "t6directsale" in icon or "t6limited" in icon:
        return "a_excluded"
    if "tiến hóa" in sub or "evo" in sub or " evo" in name:
        return "evo"
    if tier == "sss" or "sss" in sub or "3s" in sub or "tối thượng" in name or "tối thượng" in sub:
        if "tối thượng" in name or "tối thượng" in sub or "tuyệt sắc" in sub:
            return "sss_ultimate"
        return "sss_limited"
    if tier == "anime_vip" or "anime" in sub:
        return "anime_collab"
    if tier == "ss" or sub.startswith("ss"):
        if "ss+" in sub or "tuyệt sắc" in sub:
            return "ss_plus"
        if "hữu hạn" in sub or "đặc biệt" in sub:
            return "ss_limited"
        return "ss"
    if "s+" in sub or "đặc biệt" in sub or "quang vinh" in sub:
        return "s_plus"
    return "s"


def load_catalog() -> List[Dict]:
    if CATALOG_CACHE.exists():
        return json.loads(CATALOG_CACHE.read_text(encoding="utf-8"))
    if REPO_SKINS_JSON.exists():
        data = json.loads(REPO_SKINS_JSON.read_text(encoding="utf-8"))
        RESOURCES_DIR.mkdir(parents=True, exist_ok=True)
        CATALOG_CACHE.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return data
    raise FileNotFoundError(f"Không tìm thấy {REPO_SKINS_JSON}")


def download_one(url: str, dest: Path, session: requests.Session) -> bool:
    if dest.exists() and dest.stat().st_size > 200:
        return True
    try:
        resp = session.get(url, timeout=15)
        if resp.status_code == 200 and len(resp.content) > 200:
            dest.write_bytes(resp.content)
            return True
    except Exception:
        pass
    return False


def main() -> None:
    parser = argparse.ArgumentParser(description="Tải tài nguyên ghép ảnh Liên Quân về PC")
    parser.add_argument("--workers", type=int, default=16, help="Số luồng tải song song (mặc định 16)")
    args = parser.parse_args()

    THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    LABELS_DIR.mkdir(parents=True, exist_ok=True)

    catalog = load_catalog()
    eligible = [s for s in catalog if classify_tier(s) != "a_excluded"]
    unique_labels: Set[str] = {s["rarityIcon"] for s in eligible if s.get("rarityIcon")}

    print(f"Tổng skin trong kho: {len(catalog)}")
    print(f"Skin hợp lệ (EVO/3S/Anime/2S/S, đã bỏ bậc A): {len(eligible)}")
    print(f"Tổng khung & nhãn bậc chính thức: {len(unique_labels)}")

    session = requests.Session()
    session.headers.update({"User-Agent": "Mozilla/5.0 (KhoAccLienQuan/2.0)"})

    # 1. Tải nhãn bậc
    ok_labels = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [
            pool.submit(download_one, url, LABELS_DIR / label_filename(url), session)
            for url in unique_labels
        ]
        for idx, fut in enumerate(concurrent.futures.as_completed(futures), 1):
            if fut.result():
                ok_labels += 1
            if idx % 50 == 0 or idx == len(futures):
                print(f"  [Nhãn bậc] {idx}/{len(futures)} (thành công: {ok_labels})")

    # 2. Tải ảnh bìa skin
    ok_thumbs = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [
            pool.submit(download_one, s["thumb"], THUMBS_DIR / f"{safe_key(s['id'])}.jpg", session)
            for s in eligible
            if s.get("thumb")
        ]
        for idx, fut in enumerate(concurrent.futures.as_completed(futures), 1):
            if fut.result():
                ok_thumbs += 1
            if idx % 100 == 0 or idx == len(futures):
                print(f"  [Ảnh skin] {idx}/{len(futures)} (thành công: {ok_thumbs})")

    print(f"\nHoàn tất! Đã lưu offline tại: {RESOURCES_DIR}")
    print(f"  - Nhãn bậc: {ok_labels}/{len(unique_labels)}")
    print(f"  - Ảnh skin: {ok_thumbs}/{len(eligible)}")


if __name__ == "__main__":
    main()
