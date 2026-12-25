import { ImageSourcePropType } from 'react-native';
import { AppIconKey } from '../types/account';

export interface AppIconOption {
  key: AppIconKey;
  label: string;
  subtitle: string;
  source: ImageSourcePropType;
}

export const APP_ICON_OPTIONS: AppIconOption[] = [
  {
    key: 'Default',
    label: 'Mặc định',
    subtitle: 'Khiên Xanh',
    source: require('../../assets/icons/icon-default.png'),
  },
  {
    key: 'LienQuan',
    label: 'Liên Quân',
    subtitle: 'Chiến Trường',
    source: require('../../assets/icons/icon-lienquan.png'),
  },
  {
    key: 'GoldVip',
    label: 'Gold VIP',
    subtitle: 'Hoàng Gia',
    source: require('../../assets/icons/icon-goldvip.png'),
  },
  {
    key: 'Minimal',
    label: 'Tối giản',
    subtitle: 'Đen Xám',
    source: require('../../assets/icons/icon-minimal.png'),
  },
  {
    key: 'Stealth',
    label: 'Ngụy trang',
    subtitle: 'Máy Tính',
    source: require('../../assets/icons/icon-stealth.png'),
  },
];

const VALID_ICON_MAP = new Map<string, AppIconKey>(
  APP_ICON_OPTIONS.map((opt) => [opt.key.toLowerCase(), opt.key])
);

/**
 * Chuẩn hóa tên icon trả về từ native (`expo-alternate-app-icons`) về đúng `AppIconKey`.
 * Xử lý trường hợp iOS/Android trả về tiền tố như `AppIcon-LienQuan` hoặc chữ thường.
 */
export function normalizeNativeIconKey(rawName: string | null | undefined): AppIconKey | null {
  if (!rawName || typeof rawName !== 'string') return null;
  const trimmed = rawName.trim();
  if (!trimmed) return null;

  const direct = VALID_ICON_MAP.get(trimmed.toLowerCase());
  if (direct) return direct;

  const stripped = trimmed
    .replace(/^appicon[-_]?/i, '')
    .replace(/^icon[-_]?/i, '')
    .toLowerCase();
  return VALID_ICON_MAP.get(stripped) ?? null;
}

export function getAppIconOption(key?: AppIconKey | string): AppIconOption {
  const norm = key ? VALID_ICON_MAP.get(String(key).toLowerCase()) : undefined;
  return (
    APP_ICON_OPTIONS.find((opt) => opt.key === (norm || 'Default')) || APP_ICON_OPTIONS[0]
  );
}
