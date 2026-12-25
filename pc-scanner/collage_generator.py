#!/usr/bin/env python3
"""
Bộ ghép ảnh Full Acc Liên Quân 4K (Pillow) chuẩn bố cục 4 tầng giống mẫu shop:
1. Banner Thông tin kiện tướng + ghép nổi thẻ VIP + Giấy vẽ bùa
2. Dải phụ kiện: Mã Acc + Huy hiệu VIP + Nút bấm + Thông báo hạ gục
3. Lưới trang phục ưu tiên EVO -> 3S -> Anime -> 2S -> S (tự động loại bậc A) + Ô thống kê góc trái
4. Dải Tướng thông thạo dưới cùng (nếu có)
"""

import argparse
import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont, ImageOps

from download_resources import (
    LABELS_DIR,
    THUMBS_DIR,
    classify_tier,
    label_filename,
    load_catalog,
    safe_key,
)

TIER_PRIORITY: Dict[str, Tuple[int, Tuple[int, int, int], str]] = {
    "evo": (1, (255, 59, 48), "EVO"),
    "sss_ultimate": (2, (255, 69, 214), "SSS"),
    "sss_limited": (3, (244, 63, 94), "SSS"),
    "anime_collab": (4, (168, 85, 247), "COLLAB"),
    "ss_plus": (5, (245, 158, 11), "SS+"),
    "ss_limited": (6, (251, 191, 36), "SS HH"),
    "ss": (7, (234, 179, 8), "SS"),
    "s_plus": (8, (56, 189, 248), "S+"),
    "s": (9, (96, 165, 250), "S"),
}


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/arialbd.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        ]
        if bold
        else [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arial.ttf",
            "/System/Library/Fonts/Supplemental/Arial.ttf",
        ]
    )
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return ImageFont.load_default()


def cover_resize(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    return ImageOps.fit(img.convert("RGB"), (target_w, target_h), method=Image.Resampling.LANCZOS)


def open_image_safe(path: Optional[str]) -> Optional[Image.Image]:
    if not path:
        return None
    p = Path(path)
    if not p.exists():
        return None
    try:
        return Image.open(p)
    except Exception:
        return None


def draw_truncated(
    draw: ImageDraw.ImageDraw,
    text: str,
    xy: Tuple[float, float],
    font: ImageFont.ImageFont,
    fill: Tuple[int, int, int],
    max_w: int,
    anchor: str = "mm",
) -> None:
    t = str(text or "")
    while len(t) > 2 and draw.textlength(t, font=font) > max_w:
        t = t[:-1]
    if t != str(text or "") and len(t) > 2:
        t = t[:-1] + "…"
    draw.text(xy, t, font=font, fill=fill, anchor=anchor)


def generate_collage(
    scan_data: Dict,
    out_path: Path,
    profile_path: Optional[str] = None,
    vip_path: Optional[str] = None,
    mastery_path: Optional[str] = None,
    button_paths: Optional[List[str]] = None,
    kill_paths: Optional[List[str]] = None,
    columns: int = 0,
    watermark: str = "",
) -> Path:
    catalog = load_catalog()
    by_id = {s["id"]: s for s in catalog}

    raw_ids = scan_data.get("skinIds") or []
    selected: List[Dict] = []
    seen = set()
    for sid in raw_ids:
        if sid in seen or sid not in by_id:
            continue
        skin = by_id[sid]
        rank = classify_tier(skin)
        if rank == "a_excluded":
            continue
        seen.add(sid)
        selected.append(skin)

    # Sắp xếp EVO -> 3S -> Anime -> 2S -> S
    selected.sort(key=lambda s: (TIER_PRIORITY[classify_tier(s)][0], s.get("name", "")))

    W = 1920
    PAD = 20
    GAP = 8
    HERO_H = 780

    profile_img = open_image_safe(profile_path)
    vip_img = open_image_safe(vip_path)
    mastery_img = open_image_safe(mastery_path)
    btn_imgs = [im for im in (open_image_safe(p) for p in (button_paths or [])) if im]
    kill_imgs = [im for im in (open_image_safe(p) for p in (kill_paths or [])) if im]

    account_code = str(scan_data.get("accountCode") or "")
    vip_level = str(scan_data.get("vipLevel") or "")
    scroll_s = str(scan_data.get("scrollSCount") or "")
    scroll_ts = str(scan_data.get("scrollTuyetSacCount") or "")

    has_strip = bool(account_code or vip_level or btn_imgs or kill_imgs)
    STRIP_H = 118 if has_strip else 0

    cols = columns if columns > 0 else (16 if len(selected) > 130 else 12 if len(selected) > 65 else 8)
    total_cells = len(selected) + 1
    rows = max(1, math.ceil(total_cells / cols))
    grid_inner_w = W - PAD * 2
    cell_w = (grid_inner_w - GAP * (cols - 1)) // cols
    cell_h = int(cell_w * 1.46)
    GRID_H = rows * cell_h + (rows - 1) * GAP + PAD

    MASTERY_H = 0
    if mastery_img:
        ratio = min(0.22, mastery_img.height / max(1, mastery_img.width))
        MASTERY_H = int((W - PAD * 2) * ratio) + 14

    FOOTER_H = 48 if watermark else 18
    TOTAL_H = PAD + HERO_H + (STRIP_H + 12 if STRIP_H else 0) + 12 + GRID_H + (MASTERY_H + 10 if MASTERY_H else 0) + FOOTER_H

    canvas = Image.new("RGB", (W, TOTAL_H), (11, 22, 51))
    draw = ImageDraw.Draw(canvas, "RGBA")

    # 1. Banner Thông tin kiện tướng
    hero_w = W - PAD * 2
    if profile_img:
        canvas.paste(cover_resize(profile_img, hero_w, HERO_H), (PAD, PAD))
    else:
        draw.rounded_rectangle([PAD, PAD, PAD + hero_w, PAD + HERO_H], radius=16, fill=(23, 37, 84))
        draw.text(
            (W // 2, PAD + HERO_H // 2),
            "LIÊN QUÂN MOBILE • HỒ SƠ TÀI KHOẢN",
            font=load_font(48, bold=True),
            fill=(148, 163, 184),
            anchor="mm",
        )
    draw.rounded_rectangle([PAD, PAD, PAD + hero_w, PAD + HERO_H], radius=16, outline=(59, 130, 246), width=3)

    # VIP Overlay
    if vip_img:
        vx, vy, vw, vh = PAD + 540, PAD + 200, 280, 400
        canvas.paste(cover_resize(vip_img, vw, vh), (vx, vy))
        draw.rectangle([vx, vy, vx + vw, vy + vh], outline=(251, 191, 36), width=3)
    elif vip_level:
        vx, vy, vw, vh = PAD + 540, PAD + 220, 250, 340
        draw.rounded_rectangle([vx, vy, vx + vw, vy + vh], radius=14, fill=(120, 86, 30, 235), outline=(253, 230, 138), width=3)
        draw.text((vx + vw // 2, vy + 135), vip_level, font=load_font(86, bold=True), fill=(254, 243, 199), anchor="mm")
        draw.text((vx + vw // 2, vy + 275), f"VIP {vip_level}", font=load_font(34, bold=True), fill=(253, 230, 138), anchor="mm")

    # Giấy vẽ bùa S & Tuyệt Sắc
    ix, iy = PAD + 845, PAD + 445
    for label, val, fill_c, border_c in [
        ("VẼ BÙA S", scroll_s, (76, 29, 149, 235), (167, 139, 250)),
        ("TUYỆT SẮC", scroll_ts, (131, 24, 67, 235), (244, 114, 182)),
    ]:
        if not val:
            continue
        draw.rounded_rectangle([ix, iy, ix + 152, iy + 152], radius=14, fill=fill_c, outline=border_c, width=3)
        draw.text((ix + 76, iy + 40), label, font=load_font(18, bold=True), fill=(241, 245, 249), anchor="mm")
        draw.text((ix + 76, iy + 104), val, font=load_font(48, bold=True), fill=(255, 255, 255), anchor="mm")
        ix += 166

    cur_y = PAD + HERO_H + 12

    # 2. Dải phụ kiện (Mã Acc + VIP + Nút bấm + Thông báo hạ gục)
    if STRIP_H > 0:
        draw.rounded_rectangle(
            [PAD, cur_y, W - PAD, cur_y + STRIP_H],
            radius=12,
            fill=(15, 29, 68, 240),
            outline=(96, 165, 250, 110),
            width=2,
        )
        sx = PAD + 18
        if account_code:
            f_code = load_font(34, bold=True)
            draw.text((sx, cur_y + STRIP_H // 2), account_code, font=f_code, fill=(248, 250, 252), anchor="lm")
            sx += max(165, int(draw.textlength(account_code, font=f_code)) + 28)

        if vip_level:
            draw.rounded_rectangle([sx, cur_y + 14, sx + 90, cur_y + 104], radius=12, fill=(180, 110, 15), outline=(253, 230, 138), width=2)
            draw.text((sx + 45, cur_y + 40), "VIP", font=load_font(20, bold=True), fill=(254, 243, 199), anchor="mm")
            draw.text((sx + 45, cur_y + 78), vip_level, font=load_font(34, bold=True), fill=(255, 255, 255), anchor="mm")
            sx += 104

        for bi in btn_imgs:
            if sx + 96 > W - PAD - 12:
                break
            canvas.paste(cover_resize(bi, 92, 92), (sx, cur_y + 13))
            draw.rectangle([sx, cur_y + 13, sx + 92, cur_y + 105], outline=(56, 189, 248), width=2)
            sx += 102

        for ki in kill_imgs:
            if sx + 142 > W - PAD - 12:
                break
            canvas.paste(cover_resize(ki, 134, 90), (sx, cur_y + 14))
            draw.rectangle([sx, cur_y + 14, sx + 134, cur_y + 104], outline=(244, 114, 182), width=2)
            sx += 142

        cur_y += STRIP_H + 12

    # 3. Lưới trang phục (Ô đầu góc trái là bảng thống kê nhanh)
    grid_y = cur_y
    f_stat_lbl = load_font(max(11, int(cell_w * 0.12)), bold=True)
    f_stat_val = load_font(max(12, int(cell_w * 0.14)), bold=True)
    f_skin = load_font(max(10, int(cell_w * 0.125)), bold=True)
    f_hero = load_font(max(9, int(cell_w * 0.105)), bold=False)

    for idx in range(total_cells):
        r = idx // cols
        c = idx % cols
        cx = PAD + c * (cell_w + GAP)
        cy = grid_y + r * (cell_h + GAP)

        if idx == 0:
            draw.rounded_rectangle([cx, cy, cx + cell_w, cy + cell_h], radius=8, fill=(20, 42, 102), outline=(96, 165, 250), width=2)
            stats = [
                ("Tướng", str(scan_data.get("heroCount") or "--")),
                ("Skin", str(scan_data.get("skinCount") or len(selected))),
                ("Trận", str(scan_data.get("matchCount") or "--")),
                ("Tỷ lệ", str(scan_data.get("winRate") or "--")),
                ("Uy tín", str(scan_data.get("reputation") or "100")),
            ]
            step_h = (cell_h - 14) / len(stats)
            for si, (k, v) in enumerate(stats):
                ly = int(cy + 10 + si * step_h + step_h * 0.45)
                draw.text((cx + 8, ly), k, font=f_stat_lbl, fill=(147, 197, 253), anchor="lm")
                draw.text((cx + cell_w - 8, ly), v, font=f_stat_val, fill=(255, 255, 255), anchor="rm")
            continue

        skin = selected[idx - 1]
        rank = classify_tier(skin)
        _, border_rgb, short_badge = TIER_PRIORITY[rank]

        thumb_file = THUMBS_DIR / f"{safe_key(skin['id'])}.jpg"
        thumb = open_image_safe(str(thumb_file))
        if thumb:
            canvas.paste(cover_resize(thumb, cell_w, cell_h), (cx, cy))
        else:
            draw.rectangle([cx, cy, cx + cell_w, cy + cell_h], fill=(30, 41, 59))

        # Dải tối chân thẻ
        band_h = int(cell_h * 0.34)
        draw.rectangle([cx, cy + cell_h - band_h, cx + cell_w, cy + cell_h], fill=(2, 6, 23, 215))

        # Nhãn khung bậc chính thức
        label_url = skin.get("rarityIcon") or ""
        label_img = open_image_safe(str(LABELS_DIR / label_filename(label_url))) if label_url else None
        if label_img:
            label_rgba = label_img.convert("RGBA")
            max_lw = int(cell_w * 0.72)
            max_lh = int(cell_h * 0.2)
            lr = label_rgba.width / max(1, label_rgba.height)
            lw = max_lw
            lh = int(lw / lr)
            if lh > max_lh:
                lh = max_lh
                lw = int(lh * lr)
            label_resized = label_rgba.resize((max(1, lw), max(1, lh)), Image.Resampling.LANCZOS)
            canvas.paste(label_resized, (cx + (cell_w - lw) // 2, cy + 4), label_resized)
        else:
            bw = min(cell_w - 8, max(38, int(cell_w * 0.6)))
            bh = max(16, int(cell_w * 0.18))
            draw.rounded_rectangle([cx + cell_w - bw - 4, cy + 4, cx + cell_w - 4, cy + 4 + bh], radius=5, fill=border_rgb)
            draw_truncated(draw, short_badge, (cx + cell_w - bw // 2 - 4, cy + 4 + bh // 2), f_hero, (255, 255, 255), bw - 4)

        # Tên skin + tên tướng
        draw_truncated(
            draw,
            skin.get("shortName") or skin.get("name"),
            (cx + cell_w // 2, cy + cell_h - int(cell_w * 0.22)),
            f_skin,
            (248, 250, 252),
            cell_w - 8,
        )
        draw_truncated(
            draw,
            skin.get("hero"),
            (cx + cell_w // 2, cy + cell_h - int(cell_w * 0.08)),
            f_hero,
            (203, 213, 225),
            cell_w - 8,
        )

        border_w = 3 if rank in ("evo", "sss_ultimate", "sss_limited") else 2
        draw.rectangle([cx, cy, cx + cell_w, cy + cell_h], outline=border_rgb, width=border_w)

    cur_y = grid_y + GRID_H + 4

    # 4. Hàng Tướng thông thạo
    if mastery_img and MASTERY_H > 0:
        mh = MASTERY_H - 14
        canvas.paste(cover_resize(mastery_img, W - PAD * 2, mh), (PAD, cur_y))
        draw.rectangle([PAD, cur_y, W - PAD, cur_y + mh], outline=(56, 189, 248), width=2)

    if watermark:
        draw.text((W // 2, TOTAL_H - 22), watermark, font=load_font(22, bold=True), fill=(226, 232, 240), anchor="mm")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="JPEG", quality=93, optimize=True)
    print(f"Đã xuất ảnh ghép 4K thành công: {out_path} ({W}x{TOTAL_H}px, {len(selected)} skin)")
    return out_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Ghép ảnh Full Acc Liên Quân 4K từ file JSON")
    parser.add_argument("--json", required=True, help="File JSON kết quả quét skin")
    parser.add_argument("--out", default="output/collage.jpg", help="Đường dẫn ảnh đầu ra")
    parser.add_argument("--profile", default="", help="Ảnh Thông tin kiện tướng")
    parser.add_argument("--vip", default="", help="Ảnh VIP (tùy chọn)")
    parser.add_argument("--mastery", default="", help="Ảnh hàng Tướng thông thạo")
    parser.add_argument("--buttons", nargs="*", default=[], help="Danh sách ảnh Nút bấm")
    parser.add_argument("--kills", nargs="*", default=[], help="Danh sách ảnh Thông báo hạ gục")
    parser.add_argument("--columns", type=int, default=0, help="Số cột lưới skin (0 = tự động)")
    parser.add_argument("--watermark", default="", help="Chữ đóng dấu shop ở chân ảnh")
    args = parser.parse_args()

    scan_data = json.loads(Path(args.json).read_text(encoding="utf-8"))
    generate_collage(
        scan_data=scan_data,
        out_path=Path(args.out),
        profile_path=args.profile or None,
        vip_path=args.vip or None,
        mastery_path=args.mastery or None,
        button_paths=args.buttons,
        kill_paths=args.kills,
        columns=args.columns,
        watermark=args.watermark,
    )


if __name__ == "__main__":
    main()
