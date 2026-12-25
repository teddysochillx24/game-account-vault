import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import bundledSkinsJson from '../data/lienquanSkins.json';
import { GameSkinItem, SkinTier, SkinValuationRates } from '../types/account';

const SKIN_CACHE_FILE = 'lq_skins_catalog_v1.json';
const WEB_SKIN_CACHE_KEY = '__lq_skins_catalog_v1';
const REMOTE_HEROES_JSON_URL =
  'https://cdn.jsdelivr.net/gh/MLuc24/lien-quan-data@main/data/heroes.json';

interface RawHeroEntry {
  slug: string;
  name: string;
  skins?: {
    index?: number;
    name?: string;
    shortName?: string;
    rarityIcon?: string | null;
    thumb?: string | null;
    splash?: string | null;
  }[];
}

const ANIME_COLLABS: [string, string[]][] = [
  [
    'Jujutsu Kaisen',
    [
      'satoru gojo',
      'yuji itadori',
      'megumi fushiguro',
      'nobara kugisaki',
      'jujutsu sorcerer',
      'cursed corpse',
    ],
  ],
  [
    'Attack on Titan',
    ['mikasa ackermann', 'eren jaegar', 'annie leonhart', 'scout regiment', 'levi'],
  ],
  [
    'Demon Slayer',
    [
      'tanjiro kamado',
      'nezuko kamado',
      'zenitsu agatsuma',
      'inosuke hashibira',
      'butterfly mansion',
      'sát quỷ đoàn',
    ],
  ],
  ['Bleach', ['ichigo kurosaki', 'toshiro hitsugaya', 'byakuya kuchiki', 'shihakusho']],
  ['One-Punch Man', ['saitama', 'genos', 'terrible tornado']],
  ['Sword Art Online', ['kirito', 'asuna', 'stacia']],
  ['Hunter x Hunter', ['killua', 'raz gon', 'kurapika', 'hisoka']],
  ['Sailor Moon', ['sailor moon', 'sailor chibi moon', "eland'orr-tuxedo"]],
  [
    'Chuyển Sinh Thành Slime',
    ['rimuru tempest', 'milim nava', 'shion', 'veldora tempest', 'shuna', 'benimaru'],
  ],
  ['Thám Tử Conan', ['conan edogawa', 'siêu đạo chích kid']],
  ['DanDaDan', ['okarun', 'veera momo', 'gildur jiji']],
];

const SSS_EXPLICIT_NAMES = new Set([
  'airi thứ nguyên vệ thần',
  'hayate thứ nguyên vệ thần',
  'lauriel thứ nguyên vệ thần',
  'nakroth thứ nguyên vệ thần',
  "tel'annas thứ nguyên vệ thần",
  'valhein thứ nguyên vệ thần',
  'violet thứ nguyên vệ thần',
  'điêu thuyền nhật nguyệt thánh linh',
  'laville thợ săn truy ảnh',
  'liliana ma pháp tối thượng',
  'capheny càn nguyên điện chủ',
]);

const SS_EXTRA_KEYWORDS = [
  'wave',
  'echo',
  'ultraman',
  'seven',
  'mã khởi thiên ca',
  'mã đằng cửu thế',
  'mã hành vạn lý',
  'lưu thủy thần long',
  'tiên nữ mộng giới',
  'xạ thần mộng giới',
  'hoa tiêu mộng giới',
  'uyên ương mộng điệp',
  'dạ ưng',
  'tuyệt sắc',
  'cẩm y vệ',
  'vua trò chơi',
  'harley quinn',
  'kỷ nguyên hổ phách',
  'lân sư vũ thần',
  'thần phong thống lĩnh',
  'thần phong hiệp nữ',
  'capoo',
  'bugcat',
  'pompompurin',
  'kuromi',
  'my melody',
  'cinnamoroll',
  'phú quý',
  'bát vương',
  'linh hoa thần nữ',
  'linh hoa tiễn',
  'nguyệt ảnh kiếm tiên',
  'xích huyết diễm quỷ',
  'lưu ly long mẫu',
  'trấn yêu thần lộc',
  'thần sứ kiều diễm',
  'kagutsuchi',
  'lãnh chúa độc hành',
  'hỏa diệm chu tước',
  'hỏa diệm thần long',
];

function detectAnimeSeries(fullNameLow: string): string | null {
  for (const [series, patterns] of ANIME_COLLABS) {
    for (const p of patterns) {
      if (p === 'levi') {
        if (fullNameLow === 'nakroth levi') return series;
      } else if (fullNameLow.includes(p)) {
        return series;
      }
    }
  }
  return null;
}

export function classifyLienQuanSkin(
  name: string,
  rarityIcon?: string | null
): { tier: SkinTier; subLabel: string } {
  const low = name.trim().toLowerCase();
  const label = rarityIcon ? rarityIcon.split('/').pop() || '' : '';

  const animeSeries = detectAnimeSeries(low);
  if (animeSeries) {
    return { tier: 'anime_vip', subLabel: `Anime • ${animeSeries}` };
  }

  if (
    label === 'T15Limited.png' ||
    label === 'T2limited.png' ||
    SSS_EXPLICIT_NAMES.has(low) ||
    low.includes('thứ nguyên vệ thần')
  ) {
    return { tier: 'sss', subLabel: 'SSS Hữu Hạn' };
  }

  if (label === 'T25limited.png') {
    return { tier: 'ss', subLabel: 'SS+ Hữu Hạn' };
  }
  if (label === 'Label_SS_chroma_new.png' || label === 'Label_LNY_Chroma_new.png') {
    return { tier: 'ss', subLabel: 'SS Tuyệt Sắc' };
  }
  if (label === 'T3limited.png' || label === 'T35limited.png' || label === 'Label_SS_limited.png') {
    return { tier: 'ss', subLabel: 'SS Hữu Hạn' };
  }
  if (label === 'T3DirectSale.png' || label === 'T35DirectSale.png') {
    return { tier: 'ss', subLabel: 'SS' };
  }
  if (label === 'Awake_Label_1.png') {
    return { tier: 'ss', subLabel: 'SS Tiến Hóa' };
  }
  if (SS_EXTRA_KEYWORDS.some((k) => low.includes(k))) {
    return { tier: 'ss', subLabel: 'SS Đặc Biệt' };
  }

  if (label.startsWith('T4')) return { tier: 'other', subLabel: 'S+' };
  if (label.startsWith('T5')) return { tier: 'other', subLabel: 'S' };
  if (label.startsWith('T6')) return { tier: 'other', subLabel: 'A' };
  if (low.includes('quang vinh') || label.toLowerCase().includes('rank')) {
    return { tier: 'other', subLabel: 'Quang Vinh' };
  }
  return { tier: 'other', subLabel: 'Đặc biệt' };
}

export function getBundledSkinCatalog(): GameSkinItem[] {
  return bundledSkinsJson as GameSkinItem[];
}

export async function loadActiveSkinCatalog(): Promise<GameSkinItem[]> {
  const bundled = getBundledSkinCatalog();
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      raw = globalThis.localStorage?.getItem(WEB_SKIN_CACHE_KEY) ?? null;
    } else {
      const f = new File(Paths.document, SKIN_CACHE_FILE);
      if (f.exists) {
        raw = await f.text();
      }
    }
    if (raw) {
      const parsed = JSON.parse(raw) as GameSkinItem[];
      if (Array.isArray(parsed) && parsed.length >= bundled.length) {
        return parsed;
      }
    }
  } catch {
    // Fallback to bundled catalog
  }
  return bundled;
}

/**
 * Tải cập nhật kho dữ liệu trang phục mới nhất từ nguồn Garena/Cộng đồng trực tuyến.
 */
export async function refreshSkinCatalogFromRemote(): Promise<GameSkinItem[]> {
  const resp = await fetch(`${REMOTE_HEROES_JSON_URL}?t=${Date.now()}`, {
    headers: { 'Cache-Control': 'no-cache' },
  });
  if (!resp.ok) {
    throw new Error(`Không thể tải dữ liệu trang phục (HTTP ${resp.status})`);
  }
  const heroes = (await resp.json()) as RawHeroEntry[];
  if (!Array.isArray(heroes) || heroes.length < 50) {
    throw new Error('Dữ liệu trang phục tải về không hợp lệ');
  }

  const nextCatalog: GameSkinItem[] = [];
  for (const h of heroes) {
    const heroName = (h.name || '').trim();
    const heroSlug = (h.slug || '').trim();
    for (const s of h.skins || []) {
      const idx = s.index ?? 0;
      const short = (s.shortName || '').trim();
      if (idx === 1 && (short === 'Mặc định' || !s.rarityIcon)) continue;
      const name = (s.name || '').trim();
      if (!name) continue;
      const { tier, subLabel } = classifyLienQuanSkin(name, s.rarityIcon);
      nextCatalog.push({
        id: `${heroSlug}__${idx}`,
        hero: heroName,
        heroSlug,
        name,
        shortName: short || name,
        tier,
        subLabel,
        thumb: s.thumb || s.splash || '',
        splash: s.splash || s.thumb || '',
        rarityIcon: s.rarityIcon || '',
      });
    }
  }

  const serialized = JSON.stringify(nextCatalog);
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(WEB_SKIN_CACHE_KEY, serialized);
  } else {
    const f = new File(Paths.document, SKIN_CACHE_FILE);
    await f.write(serialized);
  }

  return nextCatalog;
}

export function normalizeVietnameseText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/['’`\-_.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export interface SkinSummaryStats {
  totalGameSkins: number;
  ownedCount: number;
  displayTotal: number;
  sssCount: number;
  ssCount: number;
  animeVipCount: number;
  otherCount: number;
  ownedSkins: GameSkinItem[];
}

export function summarizeAccountSkins(
  ownedIds: string[] | undefined,
  catalog: GameSkinItem[],
  reportedTotalSkins?: number
): SkinSummaryStats {
  const idSet = new Set(ownedIds || []);
  const ownedSkins: GameSkinItem[] = [];
  let sssCount = 0;
  let ssCount = 0;
  let animeVipCount = 0;
  let otherCount = 0;

  for (const skin of catalog) {
    if (idSet.has(skin.id)) {
      ownedSkins.push(skin);
      if (skin.tier === 'sss') sssCount++;
      else if (skin.tier === 'ss') ssCount++;
      else if (skin.tier === 'anime_vip') animeVipCount++;
      else otherCount++;
    }
  }

  // Sắp xếp ưu tiên hiển thị: SSS -> Anime VIP -> SS -> Khác
  const tierRank: Record<SkinTier, number> = {
    sss: 0,
    anime_vip: 1,
    ss: 2,
    other: 3,
  };
  ownedSkins.sort((a, b) => {
    if (tierRank[a.tier] !== tierRank[b.tier]) {
      return tierRank[a.tier] - tierRank[b.tier];
    }
    return a.name.localeCompare(b.name, 'vi');
  });

  const ownedCount = ownedSkins.length;
  const displayTotal =
    typeof reportedTotalSkins === 'number' && reportedTotalSkins > ownedCount
      ? reportedTotalSkins
      : ownedCount;

  return {
    totalGameSkins: catalog.length,
    ownedCount,
    displayTotal,
    sssCount,
    ssCount,
    animeVipCount,
    otherCount,
    ownedSkins,
  };
}

const LIENQUAN_QUERY_ALIASES: [RegExp, string][] = [
  [/\bnak\b/g, 'nakroth'],
  [/\bvio\b/g, 'violet'],
  [/\blau\b/g, 'lauriel'],
  [/\bflo\b/g, 'florentino'],
  [/\btel\b/g, 'tel annas'],
  [/\bval\b/g, 'valhein'],
  [/\blili\b/g, 'liliana'],
  [/\bcap\b/g, 'capheny'],
  [/\bdt\b/g, 'dieu thuyen'],
  [/\bve than\b/g, 'thu nguyen ve than'],
  [/\bgojo\b/g, 'satoru gojo'],
  [/\btanjiro\b/g, 'tanjiro kamado'],
  [/\bnezuko\b/g, 'nezuko kamado'],
  [/\bzenitsu\b/g, 'zenitsu agatsuma'],
  [/\binosuke\b/g, 'inosuke hashibira'],
  [/\bichigo\b/g, 'ichigo kurosaki'],
  [/\brimuru\b/g, 'rimuru tempest'],
  [/\bconan\b/g, 'conan edogawa'],
];

function expandLienQuanAliases(normQuery: string): string {
  let out = normQuery;
  for (const [pattern, replacement] of LIENQUAN_QUERY_ALIASES) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Khớp tự động danh sách tên trang phục từ đoạn văn bản hoặc OCR ảnh chụp màn hình game.
 * Hỗ trợ: từ điển viết tắt Liên Quân (Nak vệ thần, Tulen gojo...) và tên bị cắt dấu "..." trong game.
 */
export function matchSkinsFromText(
  rawText: string,
  catalog: GameSkinItem[]
): { matched: GameSkinItem[]; unmatchedLines: string[] } {
  const tokens = rawText
    .split(/[\r\n,;|]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);

  const normalizedCatalog = catalog.map((skin) => ({
    skin,
    normName: normalizeVietnameseText(skin.name),
    normShort: normalizeVietnameseText(skin.shortName),
    normHero: normalizeVietnameseText(skin.hero),
  }));

  const matchedMap = new Map<string, GameSkinItem>();
  const unmatchedLines: string[] = [];

  for (const token of tokens) {
    const isTruncated = /\.{2,}$|…$/.test(token);
    const clean = token
      .replace(/^[-*•+\d.)\s]+/, '')
      .replace(/\.{2,}$|…$/, '')
      .replace(/\s*\((sss|ss\+?|anime|vip|huu han|tuyet sac)\)\s*/gi, ' ')
      .trim();
    const baseNorm = normalizeVietnameseText(clean);
    const normQuery = expandLienQuanAliases(baseNorm);
    if (!normQuery || normQuery.length < 3) continue;

    // 1) Exact match on full name
    let found = normalizedCatalog.find((entry) => entry.normName === normQuery);

    // 2) Unique exact match on shortName (e.g., "Satoru Gojo", "Thợ săn truy ảnh")
    if (!found) {
      const shortMatches = normalizedCatalog.filter((e) => e.normShort === normQuery);
      if (shortMatches.length === 1) found = shortMatches[0];
    }

    // 3) Truncated prefix match for in-game grid captions like "Thứ Nguyên Vệ Th..."
    if (!found && (isTruncated || normQuery.length >= 7)) {
      const prefixMatches = normalizedCatalog
        .filter(
          (e) =>
            e.normShort.startsWith(normQuery) || e.normName.startsWith(normQuery)
        )
        .sort((a, b) => a.normName.length - b.normName.length);
      if (prefixMatches.length === 1) {
        found = prefixMatches[0];
      }
    }

    // 4) All words in query appear in full skin name (best score = tightest length match)
    if (!found) {
      const queryWords = normQuery.split(' ').filter((w) => w.length >= 2);
      if (queryWords.length >= 2) {
        const candidates = normalizedCatalog
          .filter((e) => queryWords.every((w) => e.normName.includes(w)))
          .sort((a, b) => a.normName.length - b.normName.length);
        if (candidates.length > 0) {
          found = candidates[0];
        }
      }
    }

    // 5) Substring match on shortName if query is >= 5 chars
    if (!found && normQuery.length >= 5) {
      const subMatches = normalizedCatalog
        .filter((e) => e.normShort.includes(normQuery) || e.normName.includes(normQuery))
        .sort((a, b) => a.normName.length - b.normName.length);
      if (subMatches.length === 1 || (subMatches.length > 1 && normQuery.length >= 8)) {
        found = subMatches[0];
      }
    }

    if (found) {
      matchedMap.set(found.skin.id, found.skin);
    } else {
      unmatchedLines.push(token);
    }
  }

  return {
    matched: Array.from(matchedMap.values()),
    unmatchedLines,
  };
}

/**
 * Quét & nhận diện trang phục từ văn bản trang web hoặc kết quả OCR ảnh chụp màn hình.
 * Tự động ghép 2 dòng liền kề (VD: tên tướng ở dòng trên + tên skin ở dòng dưới)
 * và tách tổng số skin hiển thị trên hồ sơ nếu có.
 */
export function scanSkinsFromMixedText(
  rawText: string,
  catalog: GameSkinItem[]
): {
  matched: GameSkinItem[];
  reportedTotal?: number;
  unmatchedCount: number;
} {
  const matchedMap = new Map<string, GameSkinItem>();

  const direct = matchSkinsFromText(rawText, catalog);
  for (const s of direct.matched) {
    matchedMap.set(s.id, s);
  }

  // Ghép các cặp dòng liền kề cho trường hợp OCR/Web tách tên tướng và tên trang phục thành 2 dòng
  const rawLines = rawText
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);
  if (rawLines.length >= 2) {
    const pairedLines: string[] = [];
    for (let i = 0; i < rawLines.length - 1; i++) {
      if (rawLines[i].length <= 28 && rawLines[i + 1].length <= 42) {
        pairedLines.push(`${rawLines[i]} ${rawLines[i + 1]}`);
      }
    }
    if (pairedLines.length > 0) {
      const paired = matchSkinsFromText(pairedLines.join('\n'), catalog);
      for (const s of paired.matched) {
        matchedMap.set(s.id, s);
      }
    }
  }

  // Quét trực tiếp cụm tên đầy đủ trong toàn bộ nội dung trang web/OCR
  const paddedNormDoc = ` ${normalizeVietnameseText(rawText)} `;
  if (paddedNormDoc.length > 8) {
    for (const skin of catalog) {
      if (matchedMap.has(skin.id)) continue;
      const normName = normalizeVietnameseText(skin.name);
      if (normName.length >= 7 && paddedNormDoc.includes(` ${normName} `)) {
        matchedMap.set(skin.id, skin);
      }
    }
  }

  // Tự động nhận diện tổng số skin hiển thị trên hồ sơ/web (VD: "245 / 1130" hoặc "Tổng skin: 245")
  let reportedTotal: number | undefined;
  const slashMatch = rawText.match(/\b(\d{1,4})\s*\/\s*(?:1\d{3}|[89]\d{2})\b/);
  if (slashMatch) {
    const val = parseInt(slashMatch[1], 10);
    if (Number.isFinite(val) && val > 0 && val <= 3000) {
      reportedTotal = val;
    }
  }
  if (reportedTotal === undefined) {
    const labelMatch = rawText.match(
      /(?:tổng\s*(?:số\s*)?(?:skin|trang\s*phục)|sở\s*hữu)\s*[:=]?\s*(\d{1,4})/i
    );
    if (labelMatch) {
      const val = parseInt(labelMatch[1], 10);
      if (Number.isFinite(val) && val > 0 && val <= 3000) {
        reportedTotal = val;
      }
    }
  }

  return {
    matched: Array.from(matchedMap.values()),
    reportedTotal,
    unmatchedCount: direct.unmatchedLines.length,
  };
}

export const DEFAULT_SKIN_VALUATION_RATES: SkinValuationRates = {
  sssPriceK: 350,
  animePriceK: 250,
  ssPriceK: 60,
  otherPriceK: 5,
};

export interface SkinValuationBreakdown {
  sssValueK: number;
  animeValueK: number;
  ssValueK: number;
  otherValueK: number;
  totalEstimatedK: number;
  buyLowK: number;
  buyHighK: number;
  effectiveOtherCount: number;
}

/**
 * Ước tính giá trị mua/bán tham khảo của tài khoản Liên Quân dựa trên số skin từng bậc.
 */
export function estimateAccountValuation(
  summary: SkinSummaryStats,
  ratesInput?: Partial<SkinValuationRates>
): SkinValuationBreakdown {
  const rates: SkinValuationRates = {
    sssPriceK: ratesInput?.sssPriceK ?? DEFAULT_SKIN_VALUATION_RATES.sssPriceK,
    animePriceK: ratesInput?.animePriceK ?? DEFAULT_SKIN_VALUATION_RATES.animePriceK,
    ssPriceK: ratesInput?.ssPriceK ?? DEFAULT_SKIN_VALUATION_RATES.ssPriceK,
    otherPriceK: ratesInput?.otherPriceK ?? DEFAULT_SKIN_VALUATION_RATES.otherPriceK,
  };

  const vipCount = summary.sssCount + summary.animeVipCount + summary.ssCount;
  const effectiveOtherCount = Math.max(
    summary.otherCount,
    Math.max(0, summary.displayTotal - vipCount)
  );

  const sssValueK = summary.sssCount * rates.sssPriceK;
  const animeValueK = summary.animeVipCount * rates.animePriceK;
  const ssValueK = summary.ssCount * rates.ssPriceK;
  const otherValueK = effectiveOtherCount * rates.otherPriceK;
  const totalEstimatedK = sssValueK + animeValueK + ssValueK + otherValueK;

  return {
    sssValueK,
    animeValueK,
    ssValueK,
    otherValueK,
    totalEstimatedK,
    buyLowK: Math.round((totalEstimatedK * 0.65) / 10) * 10,
    buyHighK: Math.round((totalEstimatedK * 0.78) / 10) * 10,
    effectiveOtherCount,
  };
}

export function formatVndFromK(amountK: number): string {
  const safe = Math.max(0, Math.round(amountK));
  if (safe === 0) return '0đ';
  return `${(safe * 1000).toLocaleString('vi-VN')}đ`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Tạo trang Web Check Skin Liên Quân hoàn chỉnh (HTML tự chứa) để xem toàn trang ngay trong app
 * hoặc chia sẻ/lưu tệp gửi khách.
 */
export function buildSkinShowcaseHtml(
  summary: SkinSummaryStats,
  accountLabel: string = 'Tài Khoản Liên Quân Mobile'
): string {
  const pct =
    summary.totalGameSkins > 0
      ? ((summary.displayTotal / summary.totalGameSkins) * 100).toFixed(1)
      : '0.0';

  const tierColor = (tier: SkinTier) =>
    tier === 'sss'
      ? '#F59E0B'
      : tier === 'anime_vip'
        ? '#EC4899'
        : tier === 'ss'
          ? '#C084FC'
          : '#64748B';

  const tierTag = (tier: SkinTier) =>
    tier === 'sss'
      ? 'SSS'
      : tier === 'anime_vip'
        ? 'ANIME VIP'
        : tier === 'ss'
          ? 'SS'
          : 'SKIN';

  const cardsHtml = summary.ownedSkins
    .map((s) => {
      const c = tierColor(s.tier);
      const img = s.thumb || s.splash;
      return `
      <div class="card" style="border-color:${c}">
        <div class="thumb-wrap">
          ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(s.name)}" loading="lazy" />` : `<div class="no-img">No Img</div>`}
          <span class="badge" style="color:${c};border-color:${c}">${tierTag(s.tier)}</span>
        </div>
        <div class="meta">
          <div class="name">${escapeHtml(s.name)}</div>
          <div class="sub">${escapeHtml(s.subLabel)}</div>
        </div>
      </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Web Check Skin Liên Quân • ${escapeHtml(accountLabel)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #0B1120; color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 14px; }
  .hero { background: linear-gradient(135deg, #131C31 0%, #0F172A 100%); border: 1px solid #1E3A5F; border-radius: 16px; padding: 16px; margin-bottom: 14px; }
  .hero-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; }
  .title { font-size: 17px; font-weight: 900; color: #F8FAFC; }
  .subtitle { font-size: 11px; color: #94A3B8; margin-top: 2px; }
  .total-pill { background: rgba(56, 189, 248, 0.14); border: 1px solid #38BDF8; color: #38BDF8; padding: 6px 11px; border-radius: 10px; font-size: 15px; font-weight: 900; white-space: nowrap; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .stat { background: #0B1120; border: 1px solid #1E293B; border-radius: 10px; padding: 8px 4px; text-align: center; }
  .stat-num { font-size: 18px; font-weight: 900; }
  .stat-lbl { font-size: 10px; color: #94A3B8; margin-top: 2px; font-weight: 700; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  @media (min-width: 640px) { .grid { grid-template-columns: repeat(5, 1fr); } }
  .card { background: #131C31; border: 1.5px solid #334155; border-radius: 12px; overflow: hidden; }
  .thumb-wrap { position: relative; width: 100%; aspect-ratio: 4 / 3; background: #0F172A; }
  .thumb-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .no-img { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #475569; font-size: 11px; }
  .badge { position: absolute; top: 5px; left: 5px; background: rgba(11, 17, 32, 0.88); border: 1px solid; padding: 2px 5px; border-radius: 5px; font-size: 8px; font-weight: 900; }
  .meta { padding: 6px 7px; }
  .name { font-size: 10.5px; font-weight: 700; color: #F8FAFC; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .sub { font-size: 9px; color: #64748B; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .footer { text-align: center; color: #475569; font-size: 11px; margin-top: 16px; }
</style>
</head>
<body>
  <div class="hero">
    <div class="hero-top">
      <div>
        <div class="title">${escapeHtml(accountLabel)}</div>
        <div class="subtitle">Web Check Skin Liên Quân • Tỷ lệ sở hữu: ${pct}% (${summary.displayTotal}/${summary.totalGameSkins})</div>
      </div>
      <div class="total-pill">${summary.displayTotal} Skin</div>
    </div>
    <div class="stats">
      <div class="stat"><div class="stat-num" style="color:#F59E0B">${summary.sssCount}</div><div class="stat-lbl">SSS</div></div>
      <div class="stat"><div class="stat-num" style="color:#EC4899">${summary.animeVipCount}</div><div class="stat-lbl">Anime VIP</div></div>
      <div class="stat"><div class="stat-num" style="color:#C084FC">${summary.ssCount}</div><div class="stat-lbl">SS</div></div>
      <div class="stat"><div class="stat-num" style="color:#94A3B8">${summary.otherCount}</div><div class="stat-lbl">Khác</div></div>
    </div>
  </div>
  <div class="grid">${cardsHtml}</div>
  <div class="footer">Tạo bởi Kho Acc Liên Quân • ${new Date().toLocaleString('vi-VN')}</div>
</body>
</html>`;
}
