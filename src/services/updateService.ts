import * as Linking from 'expo-linking';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import { AppVersionManifest, GameAccount, PhoneNumberRecord } from '../types/account';
import { performSilentAutoBackup } from './vaultStorage';

export const CURRENT_APP_VERSION = '1.7.0';
export const CURRENT_BUILD_NUMBER = 18;

// Manifest kiểm tra phiên bản trực tuyến chính thức của Kho Acc Game
const VERSION_MANIFEST_URL =
  'https://gist.githubusercontent.com/teddysochillx24/fd90bd225546d9dcec1739e7adc67ae4/raw/kho-acc-game-version.json';

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export interface UpdateCheckResult {
  hasNewVersion: boolean;
  hasOtaUpdate: boolean;
  manifest: AppVersionManifest | null;
}

/**
 * Kiểm tra xem có bản cập nhật mới (cả bản cài đặt .ipa lẫn bản cập nhật nền OTA) hay không.
 */
export async function checkAppUpdates(): Promise<UpdateCheckResult> {
  let manifest: AppVersionManifest | null = null;
  let hasNewVersion = false;
  let hasOtaUpdate = false;

  try {
    const resp = await fetch(`${VERSION_MANIFEST_URL}?t=${Date.now()}`, {
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (resp.ok) {
      manifest = (await resp.json()) as AppVersionManifest;
      if (
        compareSemver(manifest.latestVersion, CURRENT_APP_VERSION) > 0 ||
        (compareSemver(manifest.latestVersion, CURRENT_APP_VERSION) === 0 &&
          manifest.buildNumber > CURRENT_BUILD_NUMBER)
      ) {
        hasNewVersion = true;
      }
    }
  } catch {
    // Đang ngoại tuyến (Offline) -> bỏ qua yên lặng
  }

  if (Platform.OS !== 'web' && Updates.isEnabled) {
    try {
      const ota = await Updates.checkForUpdateAsync();
      if (ota.isAvailable) {
        hasOtaUpdate = true;
      }
    } catch {
      // Bản dev hoặc chưa bật máy chủ OTA riêng
    }
  }

  return {
    hasNewVersion: hasNewVersion || hasOtaUpdate,
    hasOtaUpdate,
    manifest,
  };
}

/**
 * Thực thi Cập nhật nền (OTA) sau khi BẮT BUỘC tự động sao lưu ngầm bảo vệ dữ liệu người dùng.
 */
export async function runBackgroundOtaUpdate(
  accounts: GameAccount[],
  phones?: PhoneNumberRecord[]
): Promise<void> {
  // Tự động sao lưu không cần hỏi trước khi áp dụng bản cập nhật
  await performSilentAutoBackup(accounts, 'pre_update', phones);

  if (Platform.OS === 'web') {
    globalThis.location.reload();
    return;
  }

  if (!Updates.isEnabled) {
    throw new Error(
      'Phiên bản này cần tải tệp .ipa mới để nâng cấp thay đổi hệ thống (chọn Tải bản .ipa mới).'
    );
  }

  const check = await Updates.checkForUpdateAsync();
  if (!check.isAvailable) {
    throw new Error('Không có gói cập nhật nền mới, vui lòng chọn Tải lại ứng dụng (.ipa).');
  }

  await Updates.fetchUpdateAsync();
  await Updates.reloadAsync();
}

/**
 * Tự động sao lưu ngầm ngay lập tức (không hỏi người dùng) rồi mở trang tải bản .ipa mới.
 */
export async function triggerFullIpaRedownload(
  accounts: GameAccount[],
  downloadUrl: string,
  phones?: PhoneNumberRecord[]
): Promise<{ localSaved: boolean; cloudSynced: boolean }> {
  const backupResult = await performSilentAutoBackup(accounts, 'pre_update', phones);
  await Linking.openURL(downloadUrl);
  return {
    localSaved: backupResult.localSaved,
    cloudSynced: backupResult.cloudSynced,
  };
}
