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

/**
 * Khớp tự động danh sách tên trang phục từ đoạn văn bản (VD: người bán gửi danh sách skin cách nhau bởi xuống dòng / dấu phẩy / |).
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
    const clean = token
      .replace(/^[-*•+\d.)\s]+/, '')
      .replace(/\s*\((sss|ss\+?|anime|vip|huu han|tuyet sac)\)\s*/gi, ' ')
      .trim();
    const normQuery = normalizeVietnameseText(clean);
    if (!normQuery || normQuery.length < 3) continue;

    // 1) Exact match on full name
    let found = normalizedCatalog.find((entry) => entry.normName === normQuery);

    // 2) Unique exact match on shortName (e.g., "Satoru Gojo", "Thợ săn truy ảnh")
    if (!found) {
      const shortMatches = normalizedCatalog.filter((e) => e.normShort === normQuery);
      if (shortMatches.length === 1) found = shortMatches[0];
    }

    // 3) All words in query appear in full skin name (best score = tightest length match)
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

    // 4) Substring match on shortName if query is >= 5 chars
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
