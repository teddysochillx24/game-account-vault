export type GameType = 'lienquan';

export const GAME_LABELS: Record<GameType, { name: string; short: string; accent: string; bgTint: string }> = {
  lienquan: {
    name: 'Liên Quân Mobile',
    short: 'Liên Quân',
    accent: '#F59E0B',
    bgTint: 'rgba(245, 158, 11, 0.14)',
  },
};

export type SortOrder = 'stt_asc' | 'stt_desc' | 'change_date_asc' | 'newest';

export type AppIconKey = 'Default' | 'LienQuan' | 'GoldVip' | 'Minimal' | 'Stealth';

export type SkinTier = 'sss' | 'ss' | 'anime_vip' | 'other';

export interface GameSkinItem {
  id: string;
  hero: string;
  heroSlug: string;
  name: string;
  shortName: string;
  tier: SkinTier;
  subLabel: string;
  thumb: string;
  splash: string;
  rarityIcon?: string;
}

export interface GameAccount {
  id: string;
  /** Kho chuyên biệt cho Liên Quân Mobile */
  game: GameType;
  /** Số thứ tự / Mã Acc do người dùng nhập để định danh chính xác, không tìm nhầm */
  stt: number;
  /** Nhãn phụ đi kèm Mã Acc (VD: "V10" trong "775 V10") */
  sttTag?: string;
  /** Tài khoản đăng nhập */
  username: string;
  /** Mật khẩu đăng nhập */
  password: string;
  /** Số điện thoại đăng ký / liên kết (10 số) */
  phone: string;
  /** Ngày/tháng đến hạn đổi số điện thoại cho khách (DD/MM) */
  phoneChangeDate?: string;
  /** Chủ giữ SIM / Ghi chú SĐT (VD: "Quyền", "A Huy", "Trắng thông tin", "số Quyền 42") */
  phoneHolder?: string;
  /** Thông tin Khách Đang Góp */
  installmentNote?: string;
  /** Email hoặc Gmail đang cầm đợi xoá (VD: "mail@gmail.com | pass 17/12") */
  email: string;
  /** Secret Key 2FA / AU Nếu Có (Base32 hoặc link otpauth://) */
  authenticatorSecret: string;
  /** Danh sách ảnh chụp tài khoản (tên tệp cục bộ hoặc URI) do người dùng tải lên */
  photoUris?: string[];
  /** Danh sách ID trang phục hiện có (tương thích ngược dữ liệu cũ) */
  ownedSkinIds?: string[];
  /** Tổng số skin hiển thị trên hồ sơ (tương thích ngược dữ liệu cũ) */
  reportedTotalSkins?: number;
  /** Tình trạng đã bán: true = Đã bán, false = Chưa bán */
  isSold: boolean;
  createdAt: number;
  updatedAt: number;
}

export type AccountDraft = Omit<GameAccount, 'id' | 'createdAt' | 'updatedAt'>;

export type FilterStatus = 'all' | 'available' | 'sold';

export interface PhoneNumberRecord {
  id: string;
  /** Số điện thoại chuẩn hóa (10 số) */
  phone: string;
  /** Tổng số acc đang lưu (từ Excel, Garena Recovery, hoặc chỉnh tay -1/+1) */
  importedAccCount?: number;
  /** Đánh dấu số lượng do người dùng chỉnh tay/kiểm tra Garena (không bị ghi đè tăng ngược bởi acc cũ) */
  isManualCount?: boolean;
  /** Thời điểm kiểm tra Garena Recovery gần nhất (epoch ms) */
  lastCheckedAt?: number;
  /** Thời điểm nạp tiền gia hạn SIM (+30 ngày) gần nhất (epoch ms) */
  lastTopUpAt?: number;
  /** Ngày hết hạn SIM (DD/MM/YYYY hoặc DD/MM) */
  simExpiryDate: string;
  /** Nhà mạng (Viettel, VinaPhone, MobiFone, Vietnamobile...) */
  carrier: string;
  /** Ghi chú thêm */
  note?: string;
  updatedAt: number;
}

export type PhoneNumberDraft = Omit<PhoneNumberRecord, 'id' | 'updatedAt'>;

export interface SkinValuationRates {
  sssPriceK: number;
  animePriceK: number;
  ssPriceK: number;
  otherPriceK: number;
}

export interface VaultSettings {
  biometricEnabled: boolean;
  pinEnabled: boolean;
  pinHash?: string;
  pinSalt?: string;
  autoLockOnBackground: boolean;
  /** Cho phép người dùng bỏ qua màn hình đồng bộ lần đầu để vào thẳng Offline */
  hasSeenAuthOnboarding: boolean;
  preferredIcon: AppIconKey;
  lastAutoBackupAt?: number;
  lastCloudSyncAt?: number;
  /** Đường dẫn web kiểm tra skin gần nhất do người dùng tự nhập */
  skinCheckerWebUrl?: string;
  /** Danh sách đường dẫn web kiểm tra skin đã lưu */
  skinCheckerBookmarks?: string[];
  /** Đơn giá định giá nhanh (nghìn VNĐ/skin) theo từng bậc */
  skinValuationRates?: SkinValuationRates;
  /** Link Google Sheets / Google Drive file Excel lưu tài khoản & SĐT */
  googleExcelSyncUrl?: string;
  /** Link Google Sheets / Drive riêng cho danh sách Số điện thoại (tùy chọn) */
  googlePhoneExcelUrl?: string;
  /** Link Google Sheets / Drive riêng cho kho Liên Quân (tùy chọn) */
  googleLqExcelUrl?: string;
}

export interface AutoSnapshotMeta {
  id: string;
  fileName: string;
  createdAt: number;
  accountCount: number;
  phoneCount?: number;
  reason: 'auto_change' | 'pre_update' | 'background';
}

export interface VaultPayload {
  version: 2;
  accounts: GameAccount[];
  phones?: PhoneNumberRecord[];
  updatedAt: number;
}

export interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  kdf?: 'PBKDF2-SHA256';
  iterations?: number;
  salt?: string;
  nonce: string;
  ct: string;
  exportedAt?: string;
}

export type CloudAuthProvider = 'sync_key' | 'email' | 'google';

export interface CloudUserProfile {
  id: string;
  provider: CloudAuthProvider;
  label: string;
  email?: string;
  name?: string;
  avatarUrl?: string;
  syncKeyPreview?: string;
}

/** Alias tương thích ngược */
export type GoogleUserProfile = CloudUserProfile;

export interface AppVersionManifest {
  latestVersion: string;
  buildNumber: number;
  releaseDate: string;
  title: string;
  changelog: string;
  otaSupported: boolean;
  downloadUrl: string;
}
