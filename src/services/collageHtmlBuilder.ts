import { GameSkinItem } from '../types/account';
import {
  COLLAGE_TIER_VISUALS,
  classifySkinForCollage,
  PresetAccessoryItem,
} from './collageResourceService';

export interface CollageSkinRenderItem {
  id: string;
  hero: string;
  shortName: string;
  name: string;
  thumbSrc: string;
  labelSrc: string;
  borderColor: string;
  shortBadge: string;
  rank: string;
}

export interface CollageRenderPayload {
  accountCode: string;
  shopWatermark: string;
  vipLevel: string;
  vipProgress: string;
  scrollSCount: string;
  scrollTuyetSacCount: string;
  heroCount: string;
  skinCount: string;
  matchCount: string;
  winRate: string;
  reputation: string;
  profilePhotoDataUrl: string;
  vipPhotoDataUrl: string;
  masteryPhotoDataUrl: string;
  buttonPhotoDataUrls: string[];
  killPhotoDataUrls: string[];
  presetButtons: PresetAccessoryItem[];
  presetKills: PresetAccessoryItem[];
  skins: CollageSkinRenderItem[];
  columns: number;
}

export function buildSkinRenderItem(
  skin: GameSkinItem,
  thumbSrc: string,
  labelSrc: string
): CollageSkinRenderItem {
  const rank = classifySkinForCollage(skin);
  const vis = COLLAGE_TIER_VISUALS[rank];
  return {
    id: skin.id,
    hero: skin.hero,
    shortName: skin.shortName || skin.name,
    name: skin.name,
    thumbSrc,
    labelSrc,
    borderColor: vis.borderColor,
    shortBadge: vis.shortBadge,
    rank,
  };
}

/**
 * Tạo trang HTML5 Canvas tự động vẽ tấm ảnh ghép Liên Quân chuẩn 4 tầng giống mẫu shop chuyên nghiệp:
 * 1. Banner Thông tin kiện tướng + ghép nổi VIP + Giấy vẽ bùa
 * 2. Dải phụ kiện: Mã Acc + Huy hiệu VIP + Nút bấm + Thông báo hạ gục
 * 3. Lưới trang phục ưu tiên EVO -> 3S -> 2S -> S (đã loại bậc A), ô đầu góc trái là bảng thống kê nhanh
 * 4. Dải Tướng thông thạo dưới cùng (nếu có)
 *
 * Khi vẽ xong, tự gửi `COLLAGE_READY` kèm dataURL JPEG chất lượng cao về React Native.
 */
export function buildCollageCanvasHtml(payload: CollageRenderPayload): string {
  const safeJson = JSON.stringify(payload).replace(/<\/script/gi, '<\\/script');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=4,user-scalable=yes" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #070B14;
    color: #F8FAFC;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 8px;
  }
  #status {
    font-size: 13px;
    color: #94A3B8;
    padding: 10px 14px;
    text-align: center;
  }
  #preview {
    width: 100%;
    height: auto;
    border-radius: 10px;
    border: 1px solid #1E293B;
    display: none;
  }
</style>
</head>
<body>
<div id="status">Đang dựng ảnh ghép HD...</div>
<img id="preview" alt="Collage Preview" />
<canvas id="c" style="display:none;"></canvas>
<script>
const DATA = ${safeJson};

function postRN(obj) {
  try {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(obj));
    }
  } catch (e) {}
}

function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 9000);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawCover(ctx, img, x, y, w, h) {
  const ir = img.width / img.height;
  const br = w / h;
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (ir > br) {
    sw = img.height * br;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / br;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawEllipsisText(ctx, text, x, y, maxW, align) {
  ctx.textAlign = align || 'center';
  let t = String(text || '');
  if (ctx.measureText(t).width <= maxW) {
    ctx.fillText(t, x, y);
    return;
  }
  while (t.length > 2 && ctx.measureText(t + '…').width > maxW) {
    t = t.slice(0, -1);
  }
  ctx.fillText(t + '…', x, y);
}

async function render() {
  const statusEl = document.getElementById('status');
  const W = 1800;
  const PAD = 18;
  const GAP = 8;

  // Tải ảnh chính song song
  statusEl.textContent = 'Đang tải ảnh nền & phụ kiện...';
  const [profileImg, vipImg, masteryImg, btnImgs, killImgs] = await Promise.all([
    loadImg(DATA.profilePhotoDataUrl),
    loadImg(DATA.vipPhotoDataUrl),
    loadImg(DATA.masteryPhotoDataUrl),
    Promise.all((DATA.buttonPhotoDataUrls || []).map(loadImg)),
    Promise.all((DATA.killPhotoDataUrls || []).map(loadImg)),
  ]);

  // Tải ảnh skin + nhãn bậc theo lô
  const skins = DATA.skins || [];
  const loadedThumbs = new Array(skins.length).fill(null);
  const loadedLabels = new Array(skins.length).fill(null);
  const BATCH = 20;
  for (let i = 0; i < skins.length; i += BATCH) {
    statusEl.textContent = 'Đang nạp tài nguyên trang phục (' + Math.min(i + BATCH, skins.length) + '/' + skins.length + ')...';
    const slice = skins.slice(i, i + BATCH);
    await Promise.all(slice.map(async (s, idx) => {
      const [t, l] = await Promise.all([loadImg(s.thumbSrc), loadImg(s.labelSrc)]);
      loadedThumbs[i + idx] = t;
      loadedLabels[i + idx] = l;
    }));
  }

  // Tính kích thước từng tầng
  const HERO_H = 740;
  const hasAccessories =
    Boolean(DATA.accountCode) ||
    Boolean(DATA.vipLevel) ||
    btnImgs.filter(Boolean).length > 0 ||
    killImgs.filter(Boolean).length > 0 ||
    (DATA.presetButtons && DATA.presetButtons.length > 0) ||
    (DATA.presetKills && DATA.presetKills.length > 0);
  const STRIP_H = hasAccessories ? 116 : 0;

  // Tự chọn số cột đẹp theo tổng số skin
  const cols = Math.max(6, Math.min(18, DATA.columns || (skins.length > 140 ? 16 : skins.length > 70 ? 12 : 8)));
  const totalCells = skins.length + 1; // +1 ô thống kê góc trái
  const rows = Math.max(1, Math.ceil(totalCells / cols));
  const gridInnerW = W - PAD * 2;
  const cellW = Math.floor((gridInnerW - GAP * (cols - 1)) / cols);
  const cellH = Math.round(cellW * 1.46);
  const GRID_H = rows * cellH + (rows - 1) * GAP + PAD;

  const MASTERY_H = masteryImg ? Math.round((W - PAD * 2) * Math.min(0.22, masteryImg.height / masteryImg.width)) + 16 : 0;
  const FOOTER_H = DATA.shopWatermark ? 46 : 16;

  const TOTAL_H = PAD + HERO_H + (STRIP_H ? STRIP_H + 12 : 0) + 12 + GRID_H + (MASTERY_H ? MASTERY_H + 10 : 0) + FOOTER_H;

  const canvas = document.getElementById('c');
  canvas.width = W;
  canvas.height = TOTAL_H;
  const ctx = canvas.getContext('2d');

  // Nền tổng thể kiểu Liên Quân Metallic Navy
  const bgGrad = ctx.createLinearGradient(0, 0, 0, TOTAL_H);
  bgGrad.addColorStop(0, '#0B1633');
  bgGrad.addColorStop(0.45, '#10204A');
  bgGrad.addColorStop(1, '#091228');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, TOTAL_H);

  // ==================== TẦNG 1: BANNER THÔNG TIN KIỆN TƯỚNG ====================
  const heroX = PAD;
  const heroY = PAD;
  const heroW = W - PAD * 2;

  ctx.save();
  roundRect(ctx, heroX, heroY, heroW, HERO_H, 16);
  ctx.clip();

  if (profileImg) {
    drawCover(ctx, profileImg, heroX, heroY, heroW, HERO_H);
    const shade = ctx.createLinearGradient(0, heroY, 0, heroY + HERO_H);
    shade.addColorStop(0, 'rgba(6, 12, 30, 0.12)');
    shade.addColorStop(1, 'rgba(6, 12, 30, 0.35)');
    ctx.fillStyle = shade;
    ctx.fillRect(heroX, heroY, heroW, HERO_H);
  } else {
    const fallbackGrad = ctx.createLinearGradient(heroX, heroY, heroX + heroW, heroY + HERO_H);
    fallbackGrad.addColorStop(0, '#172554');
    fallbackGrad.addColorStop(0.5, '#1E3A8A');
    fallbackGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(heroX, heroY, heroW, HERO_H);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.font = '800 54px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LIÊN QUÂN MOBILE • HỒ SƠ TÀI KHOẢN', heroX + heroW / 2, heroY + HERO_H / 2 - 12);
    ctx.font = '600 24px -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillText('Tải ảnh Thông tin kiện tướng để hiển thị nền hồ sơ thực tế', heroX + heroW / 2, heroY + HERO_H / 2 + 34);
  }

  // Ghép nổi thẻ VIP (giữa-trái giống ảnh mẫu)
  if (vipImg) {
    const vw = 270;
    const vh = 390;
    const vx = heroX + 510;
    const vy = heroY + 190;
    ctx.save();
    roundRect(ctx, vx, vy, vw, vh, 14);
    ctx.clip();
    drawCover(ctx, vipImg, vx, vy, vw, vh);
    ctx.restore();
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 3;
    roundRect(ctx, vx, vy, vw, vh, 14);
    ctx.stroke();
  } else if (DATA.vipLevel) {
    const vw = 250;
    const vh = 340;
    const vx = heroX + 510;
    const vy = heroY + 210;
    const vGrad = ctx.createLinearGradient(vx, vy, vx, vy + vh);
    vGrad.addColorStop(0, 'rgba(146, 108, 45, 0.92)');
    vGrad.addColorStop(0.55, 'rgba(92, 67, 25, 0.94)');
    vGrad.addColorStop(1, 'rgba(180, 130, 52, 0.95)');
    roundRect(ctx, vx, vy, vw, vh, 14);
    ctx.fillStyle = vGrad;
    ctx.fill();
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Khiên vàng VIP
    ctx.fillStyle = '#FEF3C7';
    ctx.font = '900 84px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(DATA.vipLevel).replace(/[^0-9]/g, '') || DATA.vipLevel, vx + vw / 2, vy + 150);
    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 32px -apple-system, sans-serif';
    ctx.fillText('VIP ' + String(DATA.vipLevel).replace(/[^0-9]/g, ''), vx + vw / 2, vy + 295);
    if (DATA.vipProgress) {
      ctx.fillStyle = '#FFFBEB';
      ctx.font = '700 20px -apple-system, sans-serif';
      ctx.fillText(DATA.vipProgress, vx + vw / 2, vy + 235);
    }
  }

  // Ghép nổi Giấy vẽ bùa S & Tuyệt Sắc
  let itemX = heroX + 795;
  const itemY = heroY + 425;
  const drawItemBox = (label, value, c1, c2, border) => {
    if (!value) return;
    const bw = 148;
    const bh = 148;
    const ig = ctx.createLinearGradient(itemX, itemY, itemX + bw, itemY + bh);
    ig.addColorStop(0, c1);
    ig.addColorStop(1, c2);
    roundRect(ctx, itemX, itemY, bw, bh, 14);
    ctx.fillStyle = ig;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '700 18px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, itemX + bw / 2, itemY + 42);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 48px -apple-system, sans-serif';
    ctx.fillText(String(value), itemX + bw / 2, itemY + 115);
    itemX += bw + 14;
  };
  drawItemBox('VẼ BÙA S', DATA.scrollSCount, '#4C1D95', '#1E1B4B', '#A78BFA');
  drawItemBox('TUYỆT SẮC', DATA.scrollTuyetSacCount, '#831843', '#4C0519', '#F472B6');

  ctx.restore();
  ctx.strokeStyle = '#3B82F6';
  ctx.lineWidth = 2.5;
  roundRect(ctx, heroX, heroY, heroW, HERO_H, 16);
  ctx.stroke();

  let curY = heroY + HERO_H + 12;

  // ==================== TẦNG 2: MÃ ACC + VIP + NÚT BẤM + THÔNG BÁO HẠ GỤC ====================
  if (STRIP_H > 0) {
    roundRect(ctx, PAD, curY, W - PAD * 2, STRIP_H, 12);
    ctx.fillStyle = 'rgba(15, 29, 68, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    let sx = PAD + 16;
    const midY = curY + STRIP_H / 2;

    // Mã Acc
    if (DATA.accountCode) {
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '900 32px -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(DATA.accountCode, sx, midY + 6);
      sx += Math.max(155, ctx.measureText(DATA.accountCode).width + 26);
    }

    // Huy hiệu VIP nhỏ
    if (DATA.vipLevel) {
      const vw = 88;
      const vh = 88;
      const vg = ctx.createLinearGradient(sx, curY + 14, sx + vw, curY + 14 + vh);
      vg.addColorStop(0, '#F59E0B');
      vg.addColorStop(1, '#92400E');
      roundRect(ctx, sx, curY + 14, vw, vh, 12);
      ctx.fillStyle = vg;
      ctx.fill();
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#FEF3C7';
      ctx.font = '900 22px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('VIP', sx + vw / 2, curY + 46);
      ctx.font = '900 34px -apple-system, sans-serif';
      ctx.fillText(String(DATA.vipLevel).replace(/[^0-9]/g, '') || DATA.vipLevel, sx + vw / 2, curY + 84);
      sx += vw + 12;
    }

    // Nút bấm (ảnh tải lên trước, sau đó preset)
    const validBtnImgs = btnImgs.filter(Boolean);
    for (const bi of validBtnImgs) {
      if (sx + 96 > W - PAD - 20) break;
      ctx.save();
      roundRect(ctx, sx, curY + 12, 92, 92, 12);
      ctx.clip();
      drawCover(ctx, bi, sx, curY + 12, 92, 92);
      ctx.restore();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      roundRect(ctx, sx, curY + 12, 92, 92, 12);
      ctx.stroke();
      sx += 102;
    }
    for (const pb of (DATA.presetButtons || [])) {
      if (sx + 132 > W - PAD - 20) break;
      const g = ctx.createLinearGradient(sx, curY + 14, sx + 126, curY + 102);
      g.addColorStop(0, pb.bgGradient[0]);
      g.addColorStop(1, pb.bgGradient[1]);
      roundRect(ctx, sx, curY + 14, 126, 88, 10);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = pb.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = pb.accent;
      ctx.font = '800 14px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NÚT BẤM • ' + pb.badge, sx + 63, curY + 42);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 15px -apple-system, sans-serif';
      drawEllipsisText(ctx, pb.name.replace(/^Nút\\s+/i, ''), sx + 63, curY + 76, 114, 'center');
      sx += 134;
    }

    // Thông báo hạ gục
    const validKillImgs = killImgs.filter(Boolean);
    for (const ki of validKillImgs) {
      if (sx + 138 > W - PAD - 12) break;
      ctx.save();
      roundRect(ctx, sx, curY + 14, 132, 88, 10);
      ctx.clip();
      drawCover(ctx, ki, sx, curY + 14, 132, 88);
      ctx.restore();
      ctx.strokeStyle = '#F472B6';
      ctx.lineWidth = 2;
      roundRect(ctx, sx, curY + 14, 132, 88, 10);
      ctx.stroke();
      sx += 140;
    }
    for (const pk of (DATA.presetKills || [])) {
      if (sx + 146 > W - PAD - 12) break;
      const g = ctx.createLinearGradient(sx, curY + 14, sx + 140, curY + 102);
      g.addColorStop(0, pk.bgGradient[0]);
      g.addColorStop(1, pk.bgGradient[1]);
      roundRect(ctx, sx, curY + 14, 140, 88, 10);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = pk.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = pk.accent;
      ctx.font = '800 13px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HẠ GỤC • ' + pk.badge, sx + 70, curY + 42);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 15px -apple-system, sans-serif';
      drawEllipsisText(ctx, pk.name.replace(/^Hạ gục\\s+/i, ''), sx + 70, curY + 76, 128, 'center');
      sx += 148;
    }

    curY += STRIP_H + 12;
  }

  // ==================== TẦNG 3: LƯỚI TRANG PHỤC (EVO -> 3S -> 2S -> S, KHÔNG BẬC A) ====================
  const gridStartY = curY;

  for (let idx = 0; idx < totalCells; idx++) {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const cx = PAD + c * (cellW + GAP);
    const cy = gridStartY + r * (cellH + GAP);

    if (idx === 0) {
      // Ô đầu góc trái: Bảng thống kê nhanh
      const sg = ctx.createLinearGradient(cx, cy, cx, cy + cellH);
      sg.addColorStop(0, '#1E3A8A');
      sg.addColorStop(1, '#0F172A');
      roundRect(ctx, cx, cy, cellW, cellH, 8);
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 2;
      ctx.stroke();

      const statLines = [
        ['Tướng', DATA.heroCount || '--'],
        ['Skin', DATA.skinCount || String(skins.length)],
        ['Trận', DATA.matchCount || '--'],
        ['Tỷ lệ', DATA.winRate || '--'],
        ['Uy tín', DATA.reputation || '100'],
      ];
      const stepH = (cellH - 16) / statLines.length;
      statLines.forEach((pair, si) => {
        const ly = cy + 14 + si * stepH + stepH * 0.45;
        ctx.fillStyle = '#93C5FD';
        ctx.font = '700 ' + Math.max(10, Math.round(cellW * 0.11)) + 'px -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(pair[0], cx + 8, ly);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 ' + Math.max(11, Math.round(cellW * 0.13)) + 'px -apple-system, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(String(pair[1]), cx + cellW - 8, ly);
      });
      continue;
    }

    const skinIdx = idx - 1;
    const skin = skins[skinIdx];
    if (!skin) continue;

    ctx.save();
    roundRect(ctx, cx, cy, cellW, cellH, 7);
    ctx.clip();

    // Ảnh bìa skin
    const thumb = loadedThumbs[skinIdx];
    if (thumb) {
      drawCover(ctx, thumb, cx, cy, cellW, cellH);
    } else {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(cx, cy, cellW, cellH);
    }

    // Dải tối chân thẻ để tên skin sắc nét
    const botGrad = ctx.createLinearGradient(0, cy + cellH * 0.58, 0, cy + cellH);
    botGrad.addColorStop(0, 'rgba(2, 6, 23, 0)');
    botGrad.addColorStop(0.55, 'rgba(2, 6, 23, 0.78)');
    botGrad.addColorStop(1, 'rgba(2, 6, 23, 0.96)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(cx, cy + cellH * 0.55, cellW, cellH * 0.45);

    // Nhãn khung bậc chính thức ở góc trên
    const labelImg = loadedLabels[skinIdx];
    if (labelImg) {
      const maxLw = cellW * 0.72;
      const maxLh = cellH * 0.2;
      const lr = labelImg.width / labelImg.height;
      let lw = maxLw;
      let lh = lw / lr;
      if (lh > maxLh) {
        lh = maxLh;
        lw = lh * lr;
      }
      ctx.drawImage(labelImg, cx + (cellW - lw) / 2, cy + 4, lw, lh);
    } else {
      // Fallback pill bậc
      const bw = Math.min(cellW - 10, Math.max(36, cellW * 0.62));
      const bh = Math.max(16, Math.round(cellW * 0.18));
      roundRect(ctx, cx + cellW - bw - 4, cy + 4, bw, bh, 5);
      ctx.fillStyle = skin.borderColor;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 ' + Math.max(9, Math.round(cellW * 0.1)) + 'px -apple-system, sans-serif';
      drawEllipsisText(ctx, skin.shortBadge, cx + cellW - bw / 2 - 4, cy + 4 + bh * 0.72, bw - 4, 'center');
    }

    // Tên skin & Tên tướng
    const nameFs = Math.max(10, Math.round(cellW * 0.125));
    const heroFs = Math.max(9, Math.round(cellW * 0.105));
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 ' + nameFs + 'px -apple-system, sans-serif';
    drawEllipsisText(ctx, skin.shortName, cx + cellW / 2, cy + cellH - heroFs - 8, cellW - 8, 'center');
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 ' + heroFs + 'px -apple-system, sans-serif';
    drawEllipsisText(ctx, skin.hero, cx + cellW / 2, cy + cellH - 5, cellW - 8, 'center');

    ctx.restore();

    // Viền khung bậc sắc nét
    ctx.strokeStyle = skin.borderColor;
    ctx.lineWidth = skin.rank === 'evo' || skin.rank.startsWith('sss') ? 3 : 2;
    roundRect(ctx, cx, cy, cellW, cellH, 7);
    ctx.stroke();
  }

  curY = gridStartY + GRID_H + 4;

  // ==================== TẦNG 4: HÀNG TƯỚNG THÔNG THẠO ====================
  if (masteryImg && MASTERY_H > 0) {
    const mh = MASTERY_H - 16;
    ctx.save();
    roundRect(ctx, PAD, curY, W - PAD * 2, mh, 12);
    ctx.clip();
    drawCover(ctx, masteryImg, PAD, curY, W - PAD * 2, mh);
    ctx.restore();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    roundRect(ctx, PAD, curY, W - PAD * 2, mh, 12);
    ctx.stroke();
    curY += MASTERY_H + 4;
  }

  // Watermark Shop
  if (DATA.shopWatermark) {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.font = '700 22px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(DATA.shopWatermark, W / 2, TOTAL_H - 16);
  }

  statusEl.textContent = 'Đang xuất ảnh JPEG chất lượng cao...';
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const preview = document.getElementById('preview');
  preview.src = dataUrl;
  preview.style.display = 'block';
  statusEl.textContent = 'Đã ghép xong (' + W + '×' + TOTAL_H + 'px • ' + skins.length + ' skin đã lọc bỏ bậc A)';

  postRN({
    type: 'COLLAGE_READY',
    width: W,
    height: TOTAL_H,
    skinCount: skins.length,
    dataUrl,
  });
}

render().catch((err) => {
  const statusEl = document.getElementById('status');
  statusEl.textContent = 'Lỗi ghép ảnh: ' + (err && err.message ? err.message : String(err));
  postRN({ type: 'COLLAGE_ERROR', error: String(err) });
});
</script>
</body>
</html>`;
}
