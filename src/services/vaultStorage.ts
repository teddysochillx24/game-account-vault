import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import {
  AutoSnapshotMeta,
  EncryptedEnvelope,
  GameAccount,
  GameType,
  PhoneNumberRecord,
  VaultPayload,
  VaultSettings,
} from '../types/account';
import {
  decryptBackupWithPassword,
  decryptLocalVault,
  encryptBackupWithPassword,
  encryptLocalVault,
} from './cryptoService';
import { syncVaultToGoogleCloud } from './supabaseService';
import {
  detectVietnameseCarrier,
  normalizeChangeDate,
  normalizePhoneDigits,
  parsePhoneAndChangeDate,
} from '../utils/phoneParser';

const VAULT_FILENAME = 'game_accounts_vault_v1.enc';
const PHONES_FILENAME = 'game_phones_vault_v1.enc';
const AUTO_BACKUP_DIR = 'auto_backups_v2';
const AUTO_BACKUP_INDEX_KEY = 'game_vault_autobackup_index_v2';
const SETTINGS_KEY = 'game_vault_settings_v1';
const WEB_VAULT_KEY = '__game_accounts_vault_v1';
const WEB_PHONES_KEY = '__game_phones_vault_v1';
const MAX_LOCAL_SNAPSHOTS = 5;

export const DEFAULT_SETTINGS: VaultSettings = {
  biometricEnabled: false,
  pinEnabled: false,
  autoLockOnBackground: true,
  hasSeenAuthOnboarding: false,
  preferredIcon: 'Default',
  skinCheckerWebUrl: '',
  skinCheckerBookmarks: ['https://lienquan.garena.vn'],
  skinValuationRates: {
    sssPriceK: 350,
    animePriceK: 250,
    ssPriceK: 60,
    otherPriceK: 5,
  },
  googleExcelSyncUrl: '',
  googlePhoneExcelUrl: process.env.EXPO_PUBLIC_DEFAULT_PHONE_SHEET_URL || '',
  googleLqExcelUrl: process.env.EXPO_PUBLIC_DEFAULT_LQ_SHEET_URL || '',
};

interface LegacyV1Account {
  id: string;
  title?: string;
  game?: GameType;
  stt?: number;
  sttTag?: string;
  username: string;
  password: string;
  phone: string;
  phoneChangeDate?: string;
  phoneHolder?: string;
  installmentNote?: string;
  email: string;
  authenticatorSecret: string;
  ownedSkinIds?: string[];
  reportedTotalSkins?: number;
  isSold: boolean;
  createdAt: number;
  updatedAt: number;
}

/**
 * Chuẩn hóa & tự động nâng cấp dữ liệu từ bản v1.0 sang v1.1 (phân luồng Liên Quân / Free Fire + STT + ngày đổi số).
 */
export function normalizeLoadedAccounts(rawList: LegacyV1Account[]): GameAccount[] {
  const counters: Record<GameType, number> = {
    lienquan: 1,
    freefire: 1,
  };

  return rawList.map((item) => {
    let game: GameType = item.game === 'freefire' || item.game === 'lienquan' ? item.game : 'lienquan';
    if (!item.game && item.title) {
      const lower = item.title.toLowerCase();
      if (lower.includes('free') || lower.includes('ff')) {
        game = 'freefire';
      }
    }

    let stt = typeof item.stt === 'number' && Number.isFinite(item.stt) && item.stt >= 0 ? item.stt : 0;
    if (!stt) {
      stt = counters[game]++;
    } else if (stt >= counters[game]) {
      counters[game] = stt + 1;
    }

    const parsedPhone = parsePhoneAndChangeDate(item.phone || '');
    const rawChangeDate = item.phoneChangeDate || parsedPhone.phoneChangeDate || '';

    return {
      id: item.id,
      game,
      stt,
      sttTag: (item.sttTag || '').trim() || undefined,
      username: item.username || '',
      password: item.password || '',
      phone: parsedPhone.phone,
      phoneChangeDate: rawChangeDate ? normalizeChangeDate(rawChangeDate) : '',
      phoneHolder: (item.phoneHolder || '').trim() || undefined,
      installmentNote: (item.installmentNote || '').trim() || undefined,
      email: item.email || '',
      authenticatorSecret: item.authenticatorSecret || '',
      ownedSkinIds: Array.isArray(item.ownedSkinIds) ? item.ownedSkinIds : [],
      reportedTotalSkins:
        typeof item.reportedTotalSkins === 'number' && Number.isFinite(item.reportedTotalSkins)
          ? item.reportedTotalSkins
          : undefined,
      isSold: Boolean(item.isSold),
      createdAt: item.createdAt || Date.now(),
      updatedAt: item.updatedAt || Date.now(),
    };
  });
}

export async function loadPhoneRecords(): Promise<PhoneNumberRecord[]> {
  try {
    let rawEncrypted: string | null = null;
    if (Platform.OS === 'web') {
      rawEncrypted = globalThis.localStorage?.getItem(WEB_PHONES_KEY) ?? null;
    } else {
      const phoneFile = new File(Paths.document, PHONES_FILENAME);
      if (phoneFile.exists) {
        rawEncrypted = await phoneFile.text();
      }
    }
    if (!rawEncrypted) return [];

    const decrypted = await decryptLocalVault(rawEncrypted);
    const parsed = JSON.parse(decrypted) as { phones?: Partial<PhoneNumberRecord>[] };
    if (!Array.isArray(parsed.phones)) return [];
    return normalizePhoneRecords(parsed.phones);
  } catch (err) {
    console.warn('Load phone records warning:', err);
    return [];
  }
}

export function normalizePhoneRecords(
  rawPhones: Partial<PhoneNumberRecord>[]
): PhoneNumberRecord[] {
  const seen = new Map<string, PhoneNumberRecord>();
  for (const item of rawPhones) {
    const cleanPhone = normalizePhoneDigits(item.phone || '');
    if (!cleanPhone) continue;
    const importedAccCount =
      typeof item.importedAccCount === 'number' && Number.isFinite(item.importedAccCount)
        ? Math.max(0, Math.round(item.importedAccCount))
        : undefined;
    const carrier = (item.carrier || '').trim() || detectVietnameseCarrier(cleanPhone);

    seen.set(cleanPhone, {
      id: item.id || `phone_${cleanPhone}`,
      phone: cleanPhone,
      importedAccCount,
      simExpiryDate: (item.simExpiryDate || '').trim(),
      carrier,
      note: (item.note || '').trim() || undefined,
      updatedAt: item.updatedAt || Date.now(),
    });
  }
  return Array.from(seen.values());
}

/**
 * Tự động hóa đồng bộ danh sách Số điện thoại & Tổng acc đang lưu theo thời gian thực
 * mỗi khi danh sách tài khoản trong Kho thay đổi (thêm / sửa SĐT / xóa / nhập Excel).
 */
export function reconcilePhonesWithAccounts(
  currentPhones: PhoneNumberRecord[],
  prevAccounts: GameAccount[],
  nextAccounts: GameAccount[],
  isBulkImport: boolean = false
): PhoneNumberRecord[] {
  const prevCounts = new Map<string, number>();
  for (const a of prevAccounts) {
    const clean = normalizePhoneDigits(a.phone || '');
    if (/^0\d{9}$/.test(clean)) {
      prevCounts.set(clean, (prevCounts.get(clean) || 0) + 1);
    }
  }

  const nextCounts = new Map<string, number>();
  for (const a of nextAccounts) {
    const clean = normalizePhoneDigits(a.phone || '');
    if (/^0\d{9}$/.test(clean)) {
      nextCounts.set(clean, (nextCounts.get(clean) || 0) + 1);
    }
  }

  const phoneMap = new Map<string, PhoneNumberRecord>();
  const now = Date.now();

  for (const p of currentPhones) {
    const norm = normalizePhoneDigits(p.phone);
    if (!norm) continue;
    phoneMap.set(norm, { ...p, phone: norm });
  }

  // Tự động thêm các SĐT 10 số mới phát sinh từ tài khoản vào danh sách SIM
  for (const [norm, nextLinked] of nextCounts.entries()) {
    if (!phoneMap.has(norm)) {
      phoneMap.set(norm, {
        id: `phone_${norm}`,
        phone: norm,
        importedAccCount: nextLinked,
        simExpiryDate: '',
        carrier: detectVietnameseCarrier(norm),
        updatedAt: now,
      });
    }
  }

  // Cập nhật số lượng acc đang lưu theo thời gian thực
  const result: PhoneNumberRecord[] = [];
  for (const [norm, rec] of phoneMap.entries()) {
    const prevLinked = prevCounts.get(norm) || 0;
    const nextLinked = nextCounts.get(norm) || 0;
    const delta = nextLinked - prevLinked;

    let nextImported = rec.importedAccCount;
    if (isBulkImport) {
      // Khi đồng bộ / nhập Excel hàng loạt: lấy giá trị thực tế lớn hơn (tránh cộng dồn lặp lại)
      if (nextLinked > 0) {
        nextImported = Math.max(nextLinked, rec.importedAccCount ?? 0);
      }
    } else if (delta !== 0) {
      const base = rec.importedAccCount !== undefined ? rec.importedAccCount : prevLinked;
      nextImported = Math.max(nextLinked, Math.max(0, base + delta));
    } else if (nextLinked > 0 && (nextImported === undefined || nextLinked > nextImported)) {
      nextImported = nextLinked;
    }

    result.push({
      ...rec,
      importedAccCount: nextImported,
      carrier: rec.carrier || detectVietnameseCarrier(norm),
      updatedAt: delta !== 0 ? now : rec.updatedAt,
    });
  }

  return result;
}

export async function savePhoneRecords(phones: PhoneNumberRecord[]): Promise<void> {
  const payload = {
    version: 1,
    phones,
    updatedAt: Date.now(),
  };
  const encrypted = await encryptLocalVault(JSON.stringify(payload));
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(WEB_PHONES_KEY, encrypted);
    return;
  }
  const phoneFile = new File(Paths.document, PHONES_FILENAME);
  await phoneFile.write(encrypted);
}

export async function loadVaultAccounts(): Promise<GameAccount[]> {
  try {
    let rawEncrypted: string | null = null;

    if (Platform.OS === 'web') {
      rawEncrypted = globalThis.localStorage?.getItem(WEB_VAULT_KEY) ?? null;
    } else {
      const vaultFile = new File(Paths.document, VAULT_FILENAME);
      if (vaultFile.exists) {
        rawEncrypted = await vaultFile.text();
      }
    }

    if (!rawEncrypted) {
      return [];
    }

    const decryptedJson = await decryptLocalVault(rawEncrypted);
    const parsed = JSON.parse(decryptedJson) as { accounts?: LegacyV1Account[] };
    if (!Array.isArray(parsed.accounts)) {
      return [];
    }
    return normalizeLoadedAccounts(parsed.accounts);
  } catch (err) {
    console.error('Failed to load vault accounts:', err);
    throw new Error('Không thể đọc dữ liệu kho lưu trữ trên thiết bị.');
  }
}

export async function saveVaultAccounts(accounts: GameAccount[]): Promise<void> {
  const payload: VaultPayload = {
    version: 2,
    accounts,
    updatedAt: Date.now(),
  };

  const encrypted = await encryptLocalVault(JSON.stringify(payload));

  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(WEB_VAULT_KEY, encrypted);
    return;
  }

  const vaultFile = new File(Paths.document, VAULT_FILENAME);
  await vaultFile.write(encrypted);
}

/**
 * TỰ ĐỘNG SAO LƯU NGẦM KHÔNG CẦN HỎI Ý KIẾN NGƯỜI DÙNG:
 * 1) Ghi ngay một bản chụp dự phòng mã hóa AES-256 trên máy (giữ tối đa 5 mốc thời gian gần nhất).
 * 2) Nếu người dùng đã đăng nhập Google (Supabase), tự động đẩy ngầm bản mã hóa lên Cloud.
 */
export async function performSilentAutoBackup(
  accounts: GameAccount[],
  reason: AutoSnapshotMeta['reason'] = 'auto_change',
  phones?: PhoneNumberRecord[]
): Promise<{ localSaved: boolean; cloudSynced: boolean; timestamp: number }> {
  const timestamp = Date.now();
  let localSaved = false;
  let cloudSynced = false;

  try {
    const payload: VaultPayload = {
      version: 2,
      accounts,
      phones,
      updatedAt: timestamp,
    };
    const encrypted = await encryptLocalVault(JSON.stringify(payload));
    const snapshotId = `snap_${timestamp}`;
    const fileName = `${snapshotId}.enc`;

    const existingList = await loadAutoSnapshotList();
    const newMeta: AutoSnapshotMeta = {
      id: snapshotId,
      fileName,
      createdAt: timestamp,
      accountCount: accounts.length,
      reason,
    };

    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(`__gv_snap_${fileName}`, encrypted);
      const nextList = [newMeta, ...existingList].slice(0, MAX_LOCAL_SNAPSHOTS);
      const removed = [newMeta, ...existingList].slice(MAX_LOCAL_SNAPSHOTS);
      for (const old of removed) {
        globalThis.localStorage?.removeItem(`__gv_snap_${old.fileName}`);
      }
      globalThis.localStorage?.setItem(AUTO_BACKUP_INDEX_KEY, JSON.stringify(nextList));
      localSaved = true;
    } else {
      const dir = new Directory(Paths.document, AUTO_BACKUP_DIR);
      if (!dir.exists) {
        dir.create({ idempotent: true });
      }
      const snapFile = new File(dir, fileName);
      await snapFile.write(encrypted);

      const all = [newMeta, ...existingList];
      const nextList = all.slice(0, MAX_LOCAL_SNAPSHOTS);
      const removed = all.slice(MAX_LOCAL_SNAPSHOTS);
      for (const old of removed) {
        try {
          const oldFile = new File(dir, old.fileName);
          if (oldFile.exists) oldFile.delete();
        } catch {
          // Bỏ qua lỗi dọn bản cũ
        }
      }

      await SecureStore.setItemAsync(AUTO_BACKUP_INDEX_KEY, JSON.stringify(nextList));
      localSaved = true;
    }
  } catch (err) {
    console.warn('Silent local auto-backup warning:', err);
  }

  try {
    cloudSynced = await syncVaultToGoogleCloud(accounts, '1.4.0', phones);
  } catch (err) {
    console.warn('Silent cloud auto-backup warning:', err);
  }

  return { localSaved, cloudSynced, timestamp };
}

export async function loadAutoSnapshotList(): Promise<AutoSnapshotMeta[]> {
  try {
    const raw =
      Platform.OS === 'web'
        ? globalThis.localStorage?.getItem(AUTO_BACKUP_INDEX_KEY) ?? null
        : await SecureStore.getItemAsync(AUTO_BACKUP_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AutoSnapshotMeta[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function restoreFromAutoSnapshot(
  snapshot: AutoSnapshotMeta
): Promise<{ accounts: GameAccount[]; phones: PhoneNumberRecord[] }> {
  let rawEncrypted: string | null = null;

  if (Platform.OS === 'web') {
    rawEncrypted = globalThis.localStorage?.getItem(`__gv_snap_${snapshot.fileName}`) ?? null;
  } else {
    const snapFile = new File(Paths.document, AUTO_BACKUP_DIR, snapshot.fileName);
    if (snapFile.exists) {
      rawEncrypted = await snapFile.text();
    }
  }

  if (!rawEncrypted) {
    throw new Error('Không tìm thấy tệp bản chụp tự động này trên máy');
  }

  const decrypted = await decryptLocalVault(rawEncrypted);
  const parsed = JSON.parse(decrypted) as {
    accounts?: LegacyV1Account[];
    phones?: Partial<PhoneNumberRecord>[];
  };
  return {
    accounts: normalizeLoadedAccounts(parsed.accounts || []),
    phones: Array.isArray(parsed.phones) ? normalizePhoneRecords(parsed.phones) : [],
  };
}

export async function loadVaultSettings(): Promise<VaultSettings> {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      raw = globalThis.localStorage?.getItem(SETTINGS_KEY) ?? null;
    } else {
      raw = await SecureStore.getItemAsync(SETTINGS_KEY);
    }

    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<VaultSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveVaultSettings(settings: VaultSettings): Promise<void> {
  const serialized = JSON.stringify(settings);
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(SETTINGS_KEY, serialized);
    return;
  }
  await SecureStore.setItemAsync(SETTINGS_KEY, serialized, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

/**
 * Xuất file Sao lưu ra iOS Share Sheet (Lưu vào Tệp / iCloud Drive / Zalo...).
 * Nếu không truyền mật khẩu (ví dụ xuất khẩn cấp khi bấm Cập nhật), dùng mật khẩu mặc định hoặc xuất JSON bảo vệ.
 */
export async function exportEncryptedBackup(
  accounts: GameAccount[],
  password?: string
): Promise<void> {
  const payload: VaultPayload = {
    version: 2,
    accounts,
    updatedAt: Date.now(),
  };

  const content =
    password && password.trim().length > 0
      ? await encryptBackupWithPassword(JSON.stringify(payload), password.trim())
      : JSON.stringify(payload, null, 2);

  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `kho-acc-backup-${dateTag}.gvault.json`;

  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const tempFile = new File(Paths.cache, fileName);
  await tempFile.write(content);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Thiết bị không hỗ trợ tính năng chia sẻ tệp');
  }

  await Sharing.shareAsync(tempFile.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Lưu file sao lưu Kho Acc Game ra Tệp / iCloud',
    UTI: 'public.json',
  });
}

export async function pickBackupFileContent(): Promise<{
  name: string;
  content: string;
  isEncrypted: boolean;
} | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });

  if (res.canceled || !res.assets || res.assets.length === 0) {
    return null;
  }

  const asset = res.assets[0];
  let content = '';

  if (Platform.OS === 'web' && asset.file) {
    content = await asset.file.text();
  } else {
    const pickedFile = new File(asset.uri);
    content = await pickedFile.text();
  }

  const parsed = JSON.parse(content) as Partial<EncryptedEnvelope & VaultPayload>;
  const isEncrypted = parsed.alg === 'AES-256-GCM' && parsed.kdf === 'PBKDF2-SHA256';

  return {
    name: asset.name,
    content,
    isEncrypted,
  };
}

export async function parseBackupAccounts(
  rawContent: string,
  password?: string
): Promise<GameAccount[]> {
  const parsed = JSON.parse(rawContent) as Partial<EncryptedEnvelope> & {
    accounts?: LegacyV1Account[];
  };

  let rawAccounts: LegacyV1Account[] | undefined;
  if (parsed.alg === 'AES-256-GCM' && parsed.kdf === 'PBKDF2-SHA256') {
    if (!password) {
      throw new Error('Vui lòng nhập mật khẩu để mở khóa file sao lưu');
    }
    const decrypted = await decryptBackupWithPassword(rawContent, password);
    const payload = JSON.parse(decrypted) as { accounts?: LegacyV1Account[] };
    rawAccounts = payload.accounts;
  } else if (Array.isArray(parsed.accounts)) {
    rawAccounts = parsed.accounts;
  } else {
    throw new Error('Nội dung file sao lưu không hợp lệ');
  }

  if (!Array.isArray(rawAccounts)) {
    throw new Error('Không tìm thấy danh sách tài khoản trong file sao lưu');
  }

  return normalizeLoadedAccounts(rawAccounts);
}
