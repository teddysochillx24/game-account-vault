import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { GameSkinItem } from '../types/account';
import { refreshSkinCatalogFromRemote } from './skinCatalogService';

const COLLAGE_ASSETS_ROOT = 'lq_collage_resources_v1';
const THUMBS_DIR_NAME = 'thumbs';
const LABELS_DIR_NAME = 'labels';
const MANIFEST_FILE_NAME = 'resource_manifest.json';

export type CollageTierRank =
  | 'evo'
  | 'sss_ultimate'
  | 'sss_limited'
  | 'anime_collab'
  | 'ss_plus'
  | 'ss_limited'
  | 'ss'
  | 's_plus'
  | 's'
  | 'a_excluded';

export interface CollageTierVisual {
  rank: CollageTierRank;
  priority: number;
  label: string;
  shortBadge: string;
  borderColor: string;
  glowColor: string;
  badgeBg: string;
  badgeText: string;
}

export const COLLAGE_TIER_VISUALS: Record<CollageTierRank, CollageTierVisual> = {
  evo: {
    rank: 'evo',
    priority: 1,
    label: 'EVO Tiến Hóa',
    shortBadge: 'EVO',
    borderColor: '#FF3B30',
    glowColor: 'rgba(255, 59, 48, 0.7)',
    badgeBg: 'linear-gradient(135deg, #FF2D55, #FF9500)',
    badgeText: '#FFFFFF',
  },
  sss_ultimate: {
    rank: 'sss_ultimate',
    priority: 2,
    label: '3S Tối Thượng / Tuyệt Sắc',
    shortBadge: 'SSS Tối Thượng',
    borderColor: '#FF45D6',
    glowColor: 'rgba(255, 69, 214, 0.65)',
    badgeBg: 'linear-gradient(135deg, #D946EF, #EC4899, #F59E0B)',
    badgeText: '#FFFFFF',
  },
  sss_limited: {
    rank: 'sss_limited',
    priority: 3,
    label: '3S Hữu Hạn',
    shortBadge: 'SSS Hữu Hạn',
    borderColor: '#F43F5E',
    glowColor: 'rgba(244, 63, 94, 0.65)',
    badgeBg: 'linear-gradient(135deg, #E11D48, #F97316)',
    badgeText: '#FFFFFF',
  },
  anime_collab: {
    rank: 'anime_collab',
    priority: 4,
    label: 'Anime / Collab',
    shortBadge: 'COLLAB',
    borderColor: '#A855F7',
    glowColor: 'rgba(168, 85, 247, 0.6)',
    badgeBg: 'linear-gradient(135deg, #7C3AED, #EC4899)',
    badgeText: '#FFFFFF',
  },
  ss_plus: {
    rank: 'ss_plus',
    priority: 5,
    label: '2S+ / 2S Tuyệt Sắc',
    shortBadge: 'SS+',
    borderColor: '#F59E0B',
    glowColor: 'rgba(245, 158, 11, 0.6)',
    badgeBg: 'linear-gradient(135deg, #F59E0B, #EF4444)',
    badgeText: '#FFFFFF',
  },
  ss_limited: {
    rank: 'ss_limited',
    priority: 6,
    label: '2S Hữu Hạn / Đặc Biệt',
    shortBadge: 'SS Hữu Hạn',
    borderColor: '#FBBF24',
    glowColor: 'rgba(251, 191, 36, 0.5)',
    badgeBg: 'linear-gradient(135deg, #D97706, #F59E0B)',
    badgeText: '#111827',
  },
  ss: {
    rank: 'ss',
    priority: 7,
    label: '2S',
    shortBadge: 'SS',
    borderColor: '#EAB308',
    glowColor: 'rgba(234, 179, 8, 0.45)',
    badgeBg: 'linear-gradient(135deg, #CA8A04, #FACC15)',
    badgeText: '#111827',
  },
  s_plus: {
    rank: 's_plus',
    priority: 8,
    label: 'S+ / Đặc Biệt',
    shortBadge: 'S+',
    borderColor: '#38BDF8',
    glowColor: 'rgba(56, 189, 248, 0.4)',
    badgeBg: 'linear-gradient(135deg, #0284C7, #38BDF8)',
    badgeText: '#FFFFFF',
  },
  s: {
    rank: 's',
    priority: 9,
    label: 'S',
    shortBadge: 'S',
    borderColor: '#60A5FA',
    glowColor: 'rgba(96, 165, 250, 0.35)',
    badgeBg: 'linear-gradient(135deg, #2563EB, #60A5FA)',
    badgeText: '#FFFFFF',
  },
  a_excluded: {
    rank: 'a_excluded',
    priority: 99,
    label: 'Bậc A (Bỏ qua)',
    shortBadge: 'A',
    borderColor: '#64748B',
    glowColor: 'transparent',
    badgeBg: '#475569',
    badgeText: '#CBD5E1',
  },
};

export interface PresetAccessoryItem {
  id: string;
  name: string;
  category: 'button' | 'kill_notify';
  badge: string;
  accent: string;
  bgGradient: [string, string];
}

/** Danh mục Nút bấm & Thông báo hạ gục phổ biến trong Liên Quân Mobile */
export const PRESET_SKILL_BUTTONS: PresetAccessoryItem[] = [
  { id: 'btn_thu_nguyen', name: 'Nút Thứ Nguyên Vệ Thần', category: 'button', badge: 'SSS', accent: '#F43F5E', bgGradient: ['#4C0519', '#881337'] },
  { id: 'btn_tuyet_sac', name: 'Nút Tuyệt Sắc', category: 'button', badge: '3S', accent: '#EC4899', bgGradient: ['#500724', '#831843'] },
  { id: 'btn_evo', name: 'Nút EVO Tiến Hóa', category: 'button', badge: 'EVO', accent: '#F97316', bgGradient: ['#431407', '#9A3412'] },
  { id: 'btn_wave', name: 'Nút WAVE Idol', category: 'button', badge: 'SS', accent: '#38BDF8', bgGradient: ['#082F49', '#0C4A6E'] },
  { id: 'btn_collab', name: 'Nút Anime Collab', category: 'button', badge: 'VIP', accent: '#A855F7', bgGradient: ['#3B0764', '#581C87'] },
  { id: 'btn_long_toc', name: 'Nút Long Tộc / Thần Long', category: 'button', badge: 'SS', accent: '#FBBF24', bgGradient: ['#451A03', '#78350F'] },
  { id: 'btn_cong_nghe', name: 'Nút Công Nghệ / Siêu Việt', category: 'button', badge: 'SS', accent: '#22D3EE', bgGradient: ['#083344', '#155E75'] },
  { id: 'btn_thien_ha', name: 'Nút Thiên Hà / Vũ Trụ', category: 'button', badge: 'SS', accent: '#818CF8', bgGradient: ['#1E1B4B', '#312E81'] },
];

export const PRESET_KILL_NOTIFICATIONS: PresetAccessoryItem[] = [
  { id: 'kill_thu_nguyen', name: 'Hạ gục Thứ Nguyên', category: 'kill_notify', badge: '3S', accent: '#F43F5E', bgGradient: ['#4C0519', '#9F1239'] },
  { id: 'kill_tuyet_sac', name: 'Hạ gục Tuyệt Sắc', category: 'kill_notify', badge: '3S', accent: '#E879F9', bgGradient: ['#4A044E', '#86198F'] },
  { id: 'kill_evo', name: 'Hạ gục EVO V', category: 'kill_notify', badge: 'EVO', accent: '#FB923C', bgGradient: ['#431407', '#C2410C'] },
  { id: 'kill_anime', name: 'Hạ gục Anime Collab', category: 'kill_notify', badge: 'ANIME', accent: '#C084FC', bgGradient: ['#3B0764', '#6B21A8'] },
  { id: 'kill_sieu_viet', name: 'Hạ gục Siêu Việt', category: 'kill_notify', badge: '2S', accent: '#38BDF8', bgGradient: ['#082F49', '#0369A1'] },
  { id: 'kill_wave', name: 'Hạ gục WAVE', category: 'kill_notify', badge: '2S', accent: '#F472B6', bgGradient: ['#500724', '#BE185D'] },
  { id: 'kill_tet', name: 'Hạ gục Thần Long / Tết', category: 'kill_notify', badge: '2S', accent: '#FBBF24', bgGradient: ['#451A03', '#B45309'] },
  { id: 'kill_dinh_cao', name: 'Hạ gục Đỉnh Cao', category: 'kill_notify', badge: 'VIP', accent: '#34D399', bgGradient: ['#022C22', '#047857'] },
];

export interface CollageResourceManifest {
  version: number;
  updatedAt: number;
  totalEligibleSkins: number;
  cachedThumbs: number;
  cachedLabels: number;
  totalLabelIcons: number;
  ready: boolean;
}

export interface ResourceDownloadProgress {
  phase: 'catalog' | 'thumbs' | 'labels' | 'done';
  current: number;
  total: number;
  message: string;
}

/**
 * Phân loại bậc ưu tiên ghép ảnh cho 1 skin.
 * Quy tắc: EVO -> 3S Tối Thượng/Tuyệt Sắc -> 3S Hữu Hạn -> Anime/Collab -> 2S+ -> 2S Hữu Hạn -> 2S -> S+ -> S.
 * Loại bỏ hoàn toàn skin bậc A.
 */
export function classifySkinForCollage(skin: GameSkinItem): CollageTierRank {
  const sub = (skin.subLabel || '').trim().toLowerCase();
  const name = (skin.name || '').trim().toLowerCase();
  const icon = (skin.rarityIcon || '').trim().toLowerCase();

  // Loại bỏ hoàn toàn bậc A
  if (
    sub === 'a' ||
    sub === 'b' ||
    sub === 'bậc a' ||
    icon.includes('t6directsale') ||
    icon.includes('t6limited')
  ) {
    return 'a_excluded';
  }

  // 1. EVO Tiến Hóa
  if (sub.includes('tiến hóa') || sub.includes('evo') || name.includes(' evo')) {
    return 'evo';
  }

  // 2. 3S Tối Thượng / Tuyệt Sắc / SSS
  if (
    skin.tier === 'sss' ||
    sub.includes('sss') ||
    sub.includes('3s') ||
    name.includes('tối thượng') ||
    sub.includes('tối thượng')
  ) {
    if (
      name.includes('tối thượng') ||
      sub.includes('tối thượng') ||
      sub.includes('tuyệt sắc')
    ) {
      return 'sss_ultimate';
    }
    return 'sss_limited';
  }

  // 3. Anime / Collab VIP
  if (skin.tier === 'anime_vip' || sub.includes('anime')) {
    return 'anime_collab';
  }

  // 4. 2S (SS+, SS Tuyệt Sắc, SS Hữu Hạn, SS Đặc Biệt, SS)
  if (skin.tier === 'ss' || sub.startsWith('ss')) {
    if (sub.includes('ss+') || sub.includes('tuyệt sắc')) {
      return 'ss_plus';
    }
    if (sub.includes('hữu hạn') || sub.includes('đặc biệt')) {
      return 'ss_limited';
    }
    return 'ss';
  }

  // 5. S+ / Đặc biệt / Quang Vinh
  if (sub.includes('s+') || sub.includes('đặc biệt') || sub.includes('quang vinh')) {
    return 's_plus';
  }

  // 6. S
  if (sub === 's' || sub.startsWith('s ')) {
    return 's';
  }

  return 's';
}

export function isEligibleForCollage(skin: GameSkinItem): boolean {
  return classifySkinForCollage(skin) !== 'a_excluded';
}

export function sortSkinsForCollage(skins: GameSkinItem[]): GameSkinItem[] {
  return skins
    .filter(isEligibleForCollage)
    .sort((a, b) => {
      const rankA = COLLAGE_TIER_VISUALS[classifySkinForCollage(a)].priority;
      const rankB = COLLAGE_TIER_VISUALS[classifySkinForCollage(b)].priority;
      if (rankA !== rankB) return rankA - rankB;
      return a.name.localeCompare(b.name, 'vi');
    });
}

export function summarizeCollageTiers(skins: GameSkinItem[]) {
  let evo = 0;
  let sss = 0;
  let anime = 0;
  let ss = 0;
  let s = 0;
  let excludedA = 0;

  for (const skin of skins) {
    const rank = classifySkinForCollage(skin);
    if (rank === 'a_excluded') excludedA++;
    else if (rank === 'evo') evo++;
    else if (rank === 'sss_ultimate' || rank === 'sss_limited') sss++;
    else if (rank === 'anime_collab') anime++;
    else if (rank === 'ss_plus' || rank === 'ss_limited' || rank === 'ss') ss++;
    else s++;
  }

  return {
    totalInput: skins.length,
    totalIncluded: skins.length - excludedA,
    excludedA,
    evo,
    sss,
    anime,
    ss,
    s,
  };
}

function getAssetsRootDir(): Directory {
  const dir = new Directory(Paths.document, COLLAGE_ASSETS_ROOT);
  if (!dir.exists) dir.create({ idempotent: true });
  return dir;
}

function getThumbsDir(): Directory {
  const dir = new Directory(getAssetsRootDir(), THUMBS_DIR_NAME);
  if (!dir.exists) dir.create({ idempotent: true });
  return dir;
}

function getLabelsDir(): Directory {
  const dir = new Directory(getAssetsRootDir(), LABELS_DIR_NAME);
  if (!dir.exists) dir.create({ idempotent: true });
  return dir;
}

function getManifestFile(): File {
  return new File(getAssetsRootDir(), MANIFEST_FILE_NAME);
}

function safeFileKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(-80);
}

function getLabelFileName(url: string): string {
  const clean = url.split('?')[0];
  const last = clean.split('/').pop() || 'label.png';
  return safeFileKey(last.replace(/\.png$/i, '')) + '.png';
}

export function getCachedThumbUri(skin: GameSkinItem): string {
  if (Platform.OS === 'web') return skin.thumb;
  const f = new File(getThumbsDir(), `${safeFileKey(skin.id)}.jpg`);
  return f.exists ? f.uri : skin.thumb;
}

export function getCachedLabelUri(rarityIconUrl?: string): string {
  if (!rarityIconUrl) return '';
  if (Platform.OS === 'web') return rarityIconUrl;
  const f = new File(getLabelsDir(), getLabelFileName(rarityIconUrl));
  return f.exists ? f.uri : rarityIconUrl;
}

export async function loadCollageResourceStatus(
  catalog: GameSkinItem[]
): Promise<CollageResourceManifest> {
  const eligible = catalog.filter(isEligibleForCollage);
  const uniqueLabels = new Set(
    eligible.map((s) => s.rarityIcon).filter((u): u is string => Boolean(u))
  );

  if (Platform.OS === 'web') {
    return {
      version: 1,
      updatedAt: Date.now(),
      totalEligibleSkins: eligible.length,
      cachedThumbs: eligible.length,
      cachedLabels: uniqueLabels.size,
      totalLabelIcons: uniqueLabels.size,
      ready: true,
    };
  }

  let updatedAt = 0;
  try {
    const mf = getManifestFile();
    if (mf.exists) {
      const parsed = JSON.parse(await mf.text()) as Partial<CollageResourceManifest>;
      updatedAt = parsed.updatedAt || 0;
    }
  } catch {
    // Bỏ qua manifest cũ lỗi
  }

  const thumbsDir = getThumbsDir();
  const labelsDir = getLabelsDir();
  let cachedThumbs = 0;
  let cachedLabels = 0;

  try {
    cachedThumbs = thumbsDir.list().length;
  } catch {
    cachedThumbs = 0;
  }
  try {
    cachedLabels = labelsDir.list().length;
  } catch {
    cachedLabels = 0;
  }

  const ready =
    cachedLabels >= Math.min(20, uniqueLabels.size) &&
    cachedThumbs >= Math.min(eligible.length * 0.6, eligible.length);

  return {
    version: 1,
    updatedAt,
    totalEligibleSkins: eligible.length,
    cachedThumbs,
    cachedLabels,
    totalLabelIcons: uniqueLabels.size,
    ready,
  };
}

/**
 * Tải toàn bộ gói tài nguyên Liên Quân (cập nhật danh sách mới nhất + nhãn khung bậc + ảnh bìa skin không bao gồm bậc A)
 * về bộ nhớ offline của thiết bị để ghép ảnh nhanh và không cần mạng lại.
 */
export async function downloadAllCollageResources(
  currentCatalog: GameSkinItem[],
  onProgress?: (p: ResourceDownloadProgress) => void,
  options?: { skipRemoteRefresh?: boolean; signal?: { aborted: boolean } }
): Promise<{ catalog: GameSkinItem[]; manifest: CollageResourceManifest }> {
  let activeCatalog = currentCatalog;

  if (!options?.skipRemoteRefresh) {
    onProgress?.({
      phase: 'catalog',
      current: 0,
      total: 1,
      message: 'Đang cập nhật danh sách skin mới nhất từ GitHub...',
    });
    try {
      const refreshed = await refreshSkinCatalogFromRemote();
      if (refreshed.length > 0) {
        activeCatalog = refreshed;
      }
    } catch {
      // Dùng bộ dữ liệu có sẵn nếu offline
    }
  }

  const eligible = activeCatalog.filter(isEligibleForCollage);
  const uniqueLabels = Array.from(
    new Set(eligible.map((s) => s.rarityIcon).filter((u): u is string => Boolean(u)))
  );

  if (Platform.OS === 'web') {
    const manifest = await loadCollageResourceStatus(activeCatalog);
    onProgress?.({
      phase: 'done',
      current: 1,
      total: 1,
      message: 'Tài nguyên đã sẵn sàng trên nền tảng Web',
    });
    return { catalog: activeCatalog, manifest };
  }

  const labelsDir = getLabelsDir();
  const thumbsDir = getThumbsDir();

  // 1. Tải toàn bộ nhãn/khung bậc chính thức (ưu tiên tải trước vì ít & nhẹ)
  let doneLabels = 0;
  const LABEL_CONCURRENCY = 8;
  for (let i = 0; i < uniqueLabels.length; i += LABEL_CONCURRENCY) {
    if (options?.signal?.aborted) break;
    const batch = uniqueLabels.slice(i, i + LABEL_CONCURRENCY);
    await Promise.all(
      batch.map(async (url) => {
        const dest = new File(labelsDir, getLabelFileName(url));
        if (!dest.exists) {
          try {
            await File.downloadFileAsync(url, dest, { idempotent: true });
          } catch {
            // Bỏ qua 1 icon lỗi mạng để tiếp tục
          }
        }
        doneLabels++;
      })
    );
    onProgress?.({
      phase: 'labels',
      current: doneLabels,
      total: uniqueLabels.length,
      message: `Đang tải khung & nhãn bậc (${doneLabels}/${uniqueLabels.length})...`,
    });
  }

  // 2. Tải ảnh bìa toàn bộ skin bậc S -> 2S -> 3S -> EVO (bỏ qua bậc A)
  let doneThumbs = 0;
  const THUMB_CONCURRENCY = 10;
  for (let i = 0; i < eligible.length; i += THUMB_CONCURRENCY) {
    if (options?.signal?.aborted) break;
    const batch = eligible.slice(i, i + THUMB_CONCURRENCY);
    await Promise.all(
      batch.map(async (skin) => {
        if (!skin.thumb) {
          doneThumbs++;
          return;
        }
        const dest = new File(thumbsDir, `${safeFileKey(skin.id)}.jpg`);
        if (!dest.exists) {
          try {
            await File.downloadFileAsync(skin.thumb, dest, { idempotent: true });
          } catch {
            // Bỏ qua ảnh lỗi mạng
          }
        }
        doneThumbs++;
      })
    );
    onProgress?.({
      phase: 'thumbs',
      current: doneThumbs,
      total: eligible.length,
      message: `Đang tải ảnh trang phục S/2S/3S/EVO (${doneThumbs}/${eligible.length})...`,
    });
  }

  const status = await loadCollageResourceStatus(activeCatalog);
  const savedManifest: CollageResourceManifest = {
    ...status,
    updatedAt: Date.now(),
    ready: status.cachedLabels > 0 && status.cachedThumbs > 0,
  };

  try {
    const mf = getManifestFile();
    mf.create({ overwrite: true });
    mf.write(JSON.stringify(savedManifest));
  } catch {
    // Bỏ qua lỗi ghi manifest
  }

  onProgress?.({
    phase: 'done',
    current: eligible.length,
    total: eligible.length,
    message: `Hoàn tất! Đã lưu ${savedManifest.cachedThumbs} ảnh skin & ${savedManifest.cachedLabels} nhãn bậc.`,
  });

  return { catalog: activeCatalog, manifest: savedManifest };
}

export async function clearCollageResourceCache(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const root = new Directory(Paths.document, COLLAGE_ASSETS_ROOT);
    if (root.exists) {
      root.delete();
    }
  } catch {
    // Bỏ qua lỗi dọn cache
  }
}

/**
 * Đọc tệp ảnh cục bộ hoặc URL thành Data URL base64 để vẽ an toàn lên HTML5 Canvas không bị lỗi CORS.
 */
export async function imageFileOrUrlToDataUrl(uri: string): Promise<string> {
  if (!uri) return '';
  if (uri.startsWith('data:')) return uri;
  if (Platform.OS === 'web') return uri;

  try {
    if (uri.startsWith('file://')) {
      const f = new File(uri);
      if (f.exists) {
        const b64 = await f.base64();
        const isPng = uri.toLowerCase().endsWith('.png');
        return `data:image/${isPng ? 'png' : 'jpeg'};base64,${b64}`;
      }
    }
  } catch {
    // Fallback
  }
  return uri;
}
